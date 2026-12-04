using System.Diagnostics;
using System.Text.Json;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Dtos;

namespace PainelControlador.Api.Services;

public interface IMetaSaudeService
{
    Task<MetaConsulta> ConsultarAsync(CancellationToken ct);
}

public class MetaSaudeService(HttpClient http, MetaOptions opts) : IMetaSaudeService
{
    private const string NaoConfigurada = "Integração com a Meta não configurada.";
    private const string AmbienteNaoConfigurado = "Ambiente não configurado no painel.";
    private static readonly int[] CodigosDeVoz = [138024, 138025];

    private sealed record Chamada(JsonElement? Corpo, string? Erro, bool Respondeu, long DuracaoMs);

    private sealed record ResultadoAmbiente(MetaAmbienteDto Dto, Chamada? Numero);

    public async Task<MetaConsulta> ConsultarAsync(CancellationToken ct)
    {
        if (!opts.IsConfigured)
            return new MetaConsulta(false, new MetaApiDto(false, null, NaoConfigurada),
                [Vazio("producao", NaoConfigurada), Vazio("homolog", NaoConfigurada)]);

        var resultados = await Task.WhenAll(
            AmbienteAsync("producao", opts.Producao, ct),
            AmbienteAsync("homolog", opts.Homolog, ct));

        var medida = resultados[0].Numero ?? resultados[1].Numero;
        var api = medida is null
            ? new MetaApiDto(false, null, AmbienteNaoConfigurado)
            : new MetaApiDto(medida.Respondeu, medida.Respondeu ? medida.DuracaoMs : null, medida.Respondeu ? null : medida.Erro);

        return new MetaConsulta(true, api, [resultados[0].Dto, resultados[1].Dto]);
    }

    private static MetaAmbienteDto Vazio(string ambiente, string erro) =>
        new(ambiente, "desconhecido", null, null, [], null, null, erro);

    private async Task<ResultadoAmbiente> AmbienteAsync(string ambiente, MetaAmbienteOptions a, CancellationToken ct)
    {
        if (!a.IsConfigured) return new ResultadoAmbiente(Vazio(ambiente, AmbienteNaoConfigurado), null);

        var numeroT = GetAsync($"{a.PhoneNumberId}?fields=display_phone_number,verified_name,name_status,status,quality_rating,messaging_limit_tier,health_status,webhook_configuration", ct);
        var contaT = GetAsync($"{a.WabaId}?fields=name,account_review_status,business_verification_status", ct);
        var appsT = GetAsync($"{a.WabaId}/subscribed_apps", ct);
        await Task.WhenAll(numeroT, contaT, appsT);
        var (numero, conta, apps) = (numeroT.Result, contaT.Result, appsT.Result);

        var n = numero.Corpo;
        var saude = Obj(n, "health_status");
        var dto = new MetaAmbienteDto(
            ambiente,
            PodeEnviar(Texto(saude, "can_send_message")),
            n is null ? null : new MetaNumeroDto(
                Texto(n, "display_phone_number"), Texto(n, "verified_name"), Texto(n, "name_status"),
                Texto(n, "status"), Texto(n, "quality_rating"), Limite(Texto(n, "messaging_limit_tier"))),
            conta.Corpo is null ? null : new MetaContaDto(
                Texto(conta.Corpo, "name"), Texto(conta.Corpo, "business_verification_status"), Texto(conta.Corpo, "account_review_status")),
            Problemas(saude),
            apps.Corpo is null || string.IsNullOrWhiteSpace(opts.AppId) ? null : Lista(apps.Corpo, "data").Any(x => Texto(Obj(x, "whatsapp_business_api_data"), "id") == opts.AppId),
            n is null ? null : new MetaWebhookDto(
                Texto(Obj(n, "webhook_configuration"), "application"), Texto(Obj(n, "webhook_configuration"), "phone_number")),
            numero.Erro ?? conta.Erro ?? apps.Erro);

        return new ResultadoAmbiente(dto, numero);
    }

    private async Task<Chamada> GetAsync(string caminho, CancellationToken ct)
    {
        var relogio = Stopwatch.StartNew();
        HttpResponseMessage resposta;
        try
        {
            resposta = await http.GetAsync(caminho, ct);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return new Chamada(null, "A Meta não respondeu em 10 segundos.", false, relogio.ElapsedMilliseconds);
        }
        catch (HttpRequestException)
        {
            return new Chamada(null, "Não foi possível conectar à Meta.", false, relogio.ElapsedMilliseconds);
        }

        var ms = relogio.ElapsedMilliseconds;
        var texto = await resposta.Content.ReadAsStringAsync(ct);
        JsonElement? corpo = null;
        try
        {
            using var doc = JsonDocument.Parse(texto);
            if (doc.RootElement.ValueKind == JsonValueKind.Object) corpo = doc.RootElement.Clone();
        }
        catch (JsonException)
        {
        }

        var erro = Obj(corpo, "error");
        if (resposta.IsSuccessStatusCode && corpo is not null && erro is null)
            return new Chamada(corpo, null, true, ms);
        return new Chamada(null, erro is null ? $"A Meta respondeu {(int)resposta.StatusCode} sem detalhes." : ErroDaGraph(erro.Value), true, ms);
    }

    internal static string ErroDaGraph(JsonElement erro) => (Inteiro(erro, "code"), Inteiro(erro, "error_subcode")) switch
    {
        (190, _) => "Token da Meta inválido ou expirado.",
        (100, 33) => "O token do painel não enxerga esta conta.",
        _ => Texto(erro, "message") ?? "A Meta devolveu um erro sem descrição.",
    };

    private static string PodeEnviar(string? valor) => valor switch
    {
        "AVAILABLE" => "sim",
        "LIMITED" => "limitado",
        "BLOCKED" => "bloqueado",
        _ => "desconhecido",
    };

    private static string? Limite(string? tier) => tier switch
    {
        "TIER_250" => "250 conversas/dia",
        "TIER_2K" => "2.000 conversas/dia",
        "TIER_10K" => "10.000 conversas/dia",
        "TIER_100K" => "100.000 conversas/dia",
        "TIER_UNLIMITED" => "sem limite",
        _ => tier,
    };

    private static List<MetaProblemaDto> Problemas(JsonElement? saude)
    {
        var lista = new List<MetaProblemaDto>();
        foreach (var entidade in Lista(saude, "entities"))
        {
            var nome = Texto(entidade, "entity_type") switch
            {
                "PHONE_NUMBER" => "Número",
                "WABA" => "Conta",
                "BUSINESS" => "Empresa",
                "APP" => "App",
                var outro => outro ?? "Meta",
            };
            foreach (var erro in Lista(entidade, "errors"))
            {
                var codigo = Inteiro(erro, "error_code") ?? 0;
                if (CodigosDeVoz.Contains(codigo)) continue;
                var (mensagem, oQueFazer) = codigo switch
                {
                    141006 => ("Conta sem forma de pagamento válida.", "Cadastrar o cartão em Cobrança e pagamentos, no Meta Business Suite."),
                    141010 => ("Empresa não verificada.", "Concluir a verificação da empresa na Central de Segurança da Meta."),
                    131000 => ("Perfil da empresa incompleto.", "Preencher endereço, telefone e site nas informações da empresa."),
                    _ => (Texto(erro, "error_description") ?? $"Erro {codigo} informado pela Meta.", Texto(erro, "possible_solution")),
                };
                lista.Add(new MetaProblemaDto(nome, codigo, mensagem, oQueFazer));
            }
        }
        return lista;
    }

    private static JsonElement? Obj(JsonElement? pai, string nome) =>
        pai is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.Object ? v : null;

    private static IEnumerable<JsonElement> Lista(JsonElement? pai, string nome) =>
        pai is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.Array ? v.EnumerateArray().ToList() : [];

    private static string? Texto(JsonElement? pai, string nome) =>
        pai is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static int? Inteiro(JsonElement? pai, string nome) =>
        pai is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : null;
}
