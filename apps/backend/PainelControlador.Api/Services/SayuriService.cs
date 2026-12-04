using System.Text;
using System.Text.Json;

namespace PainelControlador.Api.Services;

public record SayuriResultado(bool Disponivel, string? Mensagem, JsonElement? Dados);

public interface ISayuriService
{
    Task<SayuriResultado> ConversasAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct);
    Task<SayuriResultado> MensagensAsync(string ambiente, string celular, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct);
    Task<SayuriResultado> EventosContaAsync(string ambiente, int limite, CancellationToken ct);
    Task<SayuriResultado> RelatorioAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, string? setor, CancellationToken ct);
    Task<SayuriResultado> AcessosAsync(string ambiente, CancellationToken ct);
}

public class SayuriService(IHttpClientFactory factory, ILogger<SayuriService> logger) : ISayuriService
{
    private static readonly SayuriResultado Indisponivel = new(false, "Não foi possível consultar as conversas agora.", null);

    public Task<SayuriResultado> ConversasAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct) =>
        RpcAsync(ambiente, "sayuri_conversas", new { p_de = de, p_ate = ate }, ct);

    public Task<SayuriResultado> MensagensAsync(string ambiente, string celular, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct) =>
        RpcAsync(ambiente, "sayuri_mensagens", new { p_celular = celular, p_de = de, p_ate = ate }, ct);

    public Task<SayuriResultado> EventosContaAsync(string ambiente, int limite, CancellationToken ct) =>
        RpcAsync(ambiente, "sayuri_eventos_conta", new { p_limite = limite }, ct);

    public Task<SayuriResultado> RelatorioAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, string? setor, CancellationToken ct) =>
        RpcAsync(ambiente, "sayuri_relatorio", new { p_de = de, p_ate = ate, p_setor = setor }, ct);

    public Task<SayuriResultado> AcessosAsync(string ambiente, CancellationToken ct) =>
        RpcAsync(ambiente, "sayuri_acessos", new { }, ct);

    private async Task<SayuriResultado> RpcAsync(string ambiente, string funcao, object corpo, CancellationToken ct)
    {
        var client = factory.CreateClient(ambiente == "homolog" ? "supabase-homolog" : "supabase-producao");
        try
        {
            using var conteudo = new StringContent(JsonSerializer.Serialize(corpo), Encoding.UTF8, "application/json");
            using var resposta = await client.PostAsync("rpc/" + funcao, conteudo, ct);
            if (!resposta.IsSuccessStatusCode)
            {
                logger.LogWarning("Supabase {Ambiente} respondeu {Status} em rpc/{Funcao}", ambiente, (int)resposta.StatusCode, funcao);
                return Indisponivel;
            }
            using var doc = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync(ct));
            return new SayuriResultado(true, null, doc.RootElement.Clone());
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Falha ao consultar rpc/{Funcao} no Supabase {Ambiente}: {Tipo}", funcao, ambiente, ex.GetType().Name);
            return Indisponivel;
        }
    }
}
