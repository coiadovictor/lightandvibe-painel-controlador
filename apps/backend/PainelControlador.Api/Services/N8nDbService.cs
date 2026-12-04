using Npgsql;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Dtos;

namespace PainelControlador.Api.Services;

public interface IN8nDbService
{
    Task<LogStatsDto> GetLogStatsAsync(CancellationToken ct);
    Task<List<LogEntryN8nDto>> GetRecentMessagesAsync(int limit, CancellationToken ct, string? sessionId = null);
    Task<OperacaoN8nDto> GetOperacaoAsync(CancellationToken ct);
}

public class N8nDbService : IN8nDbService
{
    private readonly N8nOptions _opts;
    private readonly IEmployeeService _employees;
    private readonly ILogger<N8nDbService> _logger;

    public N8nDbService(N8nOptions opts, IEmployeeService employees, ILogger<N8nDbService> logger)
    {
        _opts = opts;
        _employees = employees;
        _logger = logger;
    }

    public async Task<LogStatsDto> GetLogStatsAsync(CancellationToken ct)
    {
        var empty = new LogStatsDto(0, 0, 0, 0, 0, 0, 0, []);
        if (!_opts.IsConfigured) return empty;

        try
        {
            await using var conn = new NpgsqlConnection(NormalizeCs(_opts.ConnectionString));
            await conn.OpenAsync(ct);

            long total = 0, sessoes = 0, hoje = 0, ultimaHora = 0, humanas = 0, ia = 0;
            var rawSessoes = new List<(string SessionId, int Total, DateTime? Ultima)>();
            // Busca TODAS as sessões para agrupar por setor

            // Exclui tipo 'tool' de todas as contagens
            await using (var cmd = new NpgsqlCommand(
                "SELECT COUNT(*) FROM n8n_chat_histories WHERE message->>'type' != 'tool'", conn))
                total = (long)(await cmd.ExecuteScalarAsync(ct) ?? 0L);

            await using (var cmd = new NpgsqlCommand(
                "SELECT COUNT(DISTINCT split_part(session_id, ':', 1)) FROM n8n_chat_histories WHERE message->>'type' != 'tool'", conn))
                sessoes = (long)(await cmd.ExecuteScalarAsync(ct) ?? 0L);

            await using (var cmd = new NpgsqlCommand(
                "SELECT COUNT(*) FROM n8n_chat_histories WHERE message->>'type' != 'tool' AND data >= CURRENT_DATE", conn))
                hoje = (long)(await cmd.ExecuteScalarAsync(ct) ?? 0L);

            await using (var cmd = new NpgsqlCommand(
                "SELECT COUNT(*) FROM n8n_chat_histories WHERE message->>'type' != 'tool' AND data >= NOW() - INTERVAL '1 hour'", conn))
                ultimaHora = (long)(await cmd.ExecuteScalarAsync(ct) ?? 0L);

            // Formato n8n: { "type": "human"|"ai", "content": "...", ... }
            await using (var cmd = new NpgsqlCommand(@"
                SELECT
                    COUNT(*) FILTER (WHERE message->>'type' = 'human') AS humanas,
                    COUNT(*) FILTER (WHERE message->>'type' IN ('ai', 'assistant')) AS ia
                FROM n8n_chat_histories
                WHERE message->>'type' != 'tool'", conn))
            await using (var reader = await cmd.ExecuteReaderAsync(ct))
            {
                if (await reader.ReadAsync(ct))
                {
                    humanas = reader.IsDBNull(0) ? 0 : reader.GetInt64(0);
                    ia      = reader.IsDBNull(1) ? 0 : reader.GetInt64(1);
                }
            }

            // Todas as sessões, ordenadas pela mais recente, excluindo tool
            await using (var cmd = new NpgsqlCommand(@"
                SELECT split_part(session_id, ':', 1) AS celular,
                       COUNT(*) AS total,
                       MAX(data) AS ultima
                FROM n8n_chat_histories
                WHERE message->>'type' != 'tool'
                GROUP BY 1
                ORDER BY MAX(data) DESC", conn))
            await using (var reader = await cmd.ExecuteReaderAsync(ct))
            {
                while (await reader.ReadAsync(ct))
                {
                    var sid = reader.GetString(0);
                    var tot = (int)reader.GetInt64(1);
                    var ult = reader.IsDBNull(2) ? (DateTime?)null : reader.GetDateTime(2);
                    rawSessoes.Add((sid, tot, ult));
                }
            }

            var phoneMap = await BuildPhoneMapAsync(ct);

            var sessoesPorSetor = rawSessoes
                .Select(s =>
                {
                    var (tel, nome, setor) = ResolveContact(s.SessionId, phoneMap);
                    return new SessaoResumoDto(s.SessionId, s.Total, s.Ultima, tel, nome, setor);
                })
                .GroupBy(s => s.Setor ?? "Sem Setor")
                .OrderBy(g => g.Key == "Sem Setor" ? "ZZZ" : g.Key)
                .Select(g => new SetorSessionsDto(g.Key, g.ToList()))
                .ToList();

            var media = sessoes > 0 ? Math.Round((double)total / sessoes, 1) : 0;
            return new LogStatsDto(total, sessoes, hoje, ultimaHora, humanas, ia, media, sessoesPorSetor);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Erro ao consultar estatísticas do banco n8n.");
            return empty;
        }
    }

    public async Task<List<LogEntryN8nDto>> GetRecentMessagesAsync(int limit = 100, CancellationToken ct = default, string? sessionId = null)
    {
        if (!_opts.IsConfigured) return [];

        try
        {
            await using var conn = new NpgsqlConnection(NormalizeCs(_opts.ConnectionString));
            await conn.OpenAsync(ct);

            var rawRows = new List<(string Id, string SessionId, string Tipo, string Conteudo, DateTime? Data)>();

            var sql = sessionId is null
                ? @"SELECT id::text, session_id,
                           COALESCE(message->>'type', 'unknown') AS tipo,
                           COALESCE(message->>'content', '') AS conteudo,
                           data
                    FROM n8n_chat_histories
                    WHERE message->>'type' != 'tool'
                    ORDER BY data DESC
                    LIMIT @limit"
                : @"SELECT id::text, session_id,
                           COALESCE(message->>'type', 'unknown') AS tipo,
                           COALESCE(message->>'content', '') AS conteudo,
                           data
                    FROM n8n_chat_histories
                    WHERE split_part(session_id, ':', 1) = @sessionId
                      AND message->>'type' != 'tool'
                    ORDER BY data DESC
                    LIMIT @limit";

            await using var cmd = new NpgsqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("limit", limit);
            if (sessionId is not null)
                cmd.Parameters.AddWithValue("sessionId", sessionId);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                rawRows.Add((
                    reader.GetString(0),
                    reader.GetString(1),
                    reader.GetString(2),
                    reader.GetString(3),
                    reader.IsDBNull(4) ? null : reader.GetDateTime(4)
                ));
            }

            var phoneMap = await BuildPhoneMapAsync(ct);

            return rawRows.Select(r =>
            {
                var (_, nome, _) = ResolveContact(r.SessionId, phoneMap);
                return new LogEntryN8nDto(r.Id, r.SessionId, r.Tipo, r.Conteudo, r.Data, nome);
            }).ToList();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Erro ao buscar mensagens do banco n8n.");
            return [];
        }
    }

    public async Task<OperacaoN8nDto> GetOperacaoAsync(CancellationToken ct)
    {
        if (!_opts.IsConfigured || string.IsNullOrWhiteSpace(_opts.WorkflowProducaoId))
            return new OperacaoN8nDto(null, null, null, "Operação do n8n não configurada no painel.");

        try
        {
            await using var conn = new NpgsqlConnection(NormalizeCs(_opts.ConnectionString));
            await conn.OpenAsync(ct);

            await using var fluxo = new NpgsqlCommand("select active from workflow_entity where id = @id", conn);
            fluxo.Parameters.AddWithValue("id", _opts.WorkflowProducaoId);
            if (await fluxo.ExecuteScalarAsync(ct) is not bool ativo)
                return new OperacaoN8nDto(null, null, null, "Fluxo de produção não encontrado no n8n.");

            await using var execucoes = new NpgsqlCommand(
                """
                select max("startedAt"),
                       count(*) filter (where status in ('error', 'crashed') and "startedAt" > now() - interval '24 hours')
                from execution_entity
                where "workflowId" = @id
                """, conn);
            execucoes.Parameters.AddWithValue("id", _opts.WorkflowProducaoId);
            await using var reader = await execucoes.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            DateTime? ultima = reader.IsDBNull(0) ? null : reader.GetFieldValue<DateTime>(0).ToUniversalTime();
            return new OperacaoN8nDto(ativo, ultima, (int)reader.GetInt64(1), null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Falha ao consultar a operação do n8n");
            return new OperacaoN8nDto(null, null, null, "Não foi possível consultar o n8n.");
        }
    }

    // Converte URI postgres:// para formato key=value aceito pelo Npgsql
    private static string NormalizeCs(string cs)
    {
        if (!cs.StartsWith("postgres://") && !cs.StartsWith("postgresql://"))
            return cs;

        var uri = new Uri(cs);
        var userParts = uri.UserInfo.Split(':', 2);
        var user = userParts[0];
        var pass = userParts.Length > 1 ? Uri.UnescapeDataString(userParts[1]) : "";
        var db   = uri.AbsolutePath.TrimStart('/');

        var sslMode = "Prefer";
        foreach (var param in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = param.Split('=', 2);
            if (kv.Length == 2 && kv[0] == "sslmode")
                sslMode = kv[1] switch { "disable" => "Disable", "require" => "Require", _ => "Prefer" };
        }

        return $"Host={uri.Host};Port={uri.Port};Database={db};Username={user};Password={pass};SSL Mode={sslMode};Trust Server Certificate=true";
    }

    // Monta dicionário: últimos 11 dígitos do celular → (nome, setor)
    private async Task<Dictionary<string, (string Name, string? Setor)>> BuildPhoneMapAsync(CancellationToken ct)
    {
        try
        {
            var lista = await _employees.ListAsync(ct);
            return lista
                .Where(e => !string.IsNullOrWhiteSpace(e.Phone) && !string.IsNullOrWhiteSpace(e.Name))
                .Select(e => (Digits: OnlyDigits(e.Phone!), e.Name, e.Setor))
                .Where(x => x.Digits.Length >= 8)
                .DistinctBy(x => x.Digits.Length >= 11 ? x.Digits[^11..] : x.Digits)
                .ToDictionary(
                    x => x.Digits.Length >= 11 ? x.Digits[^11..] : x.Digits,
                    x => (x.Name, x.Setor)
                );
        }
        catch
        {
            return [];
        }
    }

    // Extrai telefone, nome e setor a partir do session_id
    internal static (string? Telefone, string? NomeFuncionario, string? Setor) ResolveContact(
        string sessionId, Dictionary<string, (string Name, string? Setor)> phoneMap)
    {
        var digits = OnlyDigits(sessionId.Split(':')[0]);
        if (digits.Length < 8) return (null, null, null);

        foreach (var len in new[] { 11, 10, 8 })
        {
            if (digits.Length < len) continue;
            var suffix = digits[^len..];
            if (phoneMap.TryGetValue(suffix, out var info))
                return (FormatPhone(digits), info.Name, info.Setor);
        }

        if (digits.Length == 12 && digits.StartsWith("55"))
        {
            var comNonoDigito = digits[2..4] + "9" + digits[4..];
            if (phoneMap.TryGetValue(comNonoDigito, out var info))
                return (FormatPhone(digits), info.Name, info.Setor);
        }

        var formattedTel = digits.Length >= 10 ? FormatPhone(digits) : null;
        return (formattedTel, null, null);
    }

    private static string OnlyDigits(string s)
        => new(s.Where(char.IsDigit).ToArray());

    // Formata número brasileiro: 55 (11) 9 8765-4321
    internal static string FormatPhone(string digits)
    {
        // Remove DDI 55 se presente
        if ((digits.Length == 13 || digits.Length == 12) && digits.StartsWith("55"))
            digits = digits[2..];
        return digits.Length == 11
            ? $"({digits[..2]}) {digits[2..7]}-{digits[7..]}"
            : digits.Length == 10
                ? $"({digits[..2]}) {digits[2..6]}-{digits[6..]}"
                : digits;
    }
}
