using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class SayuriServiceTests
{
    private static readonly DateTimeOffset De = new(2026, 12, 4, 0, 0, 0, TimeSpan.FromHours(-3));
    private static readonly DateTimeOffset Ate = new(2026, 12, 5, 0, 0, 0, TimeSpan.FromHours(-3));

    private sealed class RegistroFake : ILogger<SayuriService>
    {
        public List<string> Linhas { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => Linhas.Add(formatter(state, exception));
    }

    private static readonly RegistroFake Registro = new();

    private sealed class Fabrica : Dictionary<string, HttpClient>, IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => this[name];
    }

    private static (SayuriService svc, FakeHttpHandler prod, FakeHttpHandler hml) Montar(Func<HttpRequestMessage, HttpResponseMessage>? responder = null)
    {
        var prod = new FakeHttpHandler();
        var hml = new FakeHttpHandler();
        if (responder is not null) { prod.Responder = responder; hml.Responder = responder; }
        else { prod.Responder = _ => Json("[]"); hml.Responder = _ => Json("[]"); }
        var fabrica = new Fabrica
        {
            ["supabase-producao"] = new HttpClient(prod) { BaseAddress = new Uri("https://prod.local/rest/v1/") },
            ["supabase-homolog"] = new HttpClient(hml) { BaseAddress = new Uri("https://hml.local/rest/v1/") },
        };
        return (new SayuriService(fabrica, Registro), prod, hml);
    }

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    [Fact]
    public async Task Conversas_ChamaORpcNoClienteDoAmbiente()
    {
        var (svc, prod, hml) = Montar(_ => Json("""[{"celular":"5511@s.whatsapp.net","mensagens":2}]"""));

        var r = await svc.ConversasAsync("homolog", De, Ate, CancellationToken.None);

        Assert.Empty(prod.Requests);
        var req = Assert.Single(hml.Requests);
        Assert.Equal(HttpMethod.Post, req.Method);
        Assert.Equal("/rest/v1/rpc/sayuri_conversas", req.RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(hml.Bodies[0]);
        Assert.Equal(De, corpo.RootElement.GetProperty("p_de").GetDateTimeOffset());
        Assert.Equal(Ate, corpo.RootElement.GetProperty("p_ate").GetDateTimeOffset());
        Assert.True(r.Disponivel);
        Assert.Null(r.Mensagem);
        Assert.Equal(2, r.Dados!.Value[0].GetProperty("mensagens").GetInt32());
    }

    [Fact]
    public async Task Conversas_ProducaoUsaOClienteDeProducao()
    {
        var (svc, prod, hml) = Montar();

        await svc.ConversasAsync("producao", De, Ate, CancellationToken.None);

        Assert.Single(prod.Requests);
        Assert.Empty(hml.Requests);
    }

    [Fact]
    public async Task Mensagens_EnviaOCelular()
    {
        var (svc, prod, _) = Montar();

        await svc.MensagensAsync("producao", "5511999999999@s.whatsapp.net", De, Ate, CancellationToken.None);

        Assert.Equal("/rest/v1/rpc/sayuri_mensagens", prod.Requests[0].RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(prod.Bodies[0]);
        Assert.Equal("5511999999999@s.whatsapp.net", corpo.RootElement.GetProperty("p_celular").GetString());
    }

    [Fact]
    public async Task EventosConta_EnviaOLimite()
    {
        var (svc, prod, _) = Montar();

        await svc.EventosContaAsync("producao", 20, CancellationToken.None);

        Assert.Equal("/rest/v1/rpc/sayuri_eventos_conta", prod.Requests[0].RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(prod.Bodies[0]);
        Assert.Equal(20, corpo.RootElement.GetProperty("p_limite").GetInt32());
    }

    [Fact]
    public async Task Relatorio_EnviaPeriodoESetor()
    {
        var (svc, prod, _) = Montar(_ => Json("""{"adocao":{"atendidos":3}}"""));

        var r = await svc.RelatorioAsync("producao", De, Ate, "RECURSOS HUMANOS", CancellationToken.None);

        Assert.Equal("/rest/v1/rpc/sayuri_relatorio", prod.Requests[0].RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(prod.Bodies[0]);
        Assert.Equal("RECURSOS HUMANOS", corpo.RootElement.GetProperty("p_setor").GetString());
        Assert.Equal(De, corpo.RootElement.GetProperty("p_de").GetDateTimeOffset());
        Assert.Equal(3, r.Dados!.Value.GetProperty("adocao").GetProperty("atendidos").GetInt32());
    }

    [Fact]
    public async Task Relatorio_SemSetorEnviaNulo()
    {
        var (svc, prod, _) = Montar(_ => Json("{}"));

        await svc.RelatorioAsync("producao", De, Ate, null, CancellationToken.None);

        using var corpo = JsonDocument.Parse(prod.Bodies[0]);
        Assert.Equal(JsonValueKind.Null, corpo.RootElement.GetProperty("p_setor").ValueKind);
    }

    [Fact]
    public async Task Acessos_ChamaORpcSemParametros()
    {
        var (svc, prod, hml) = Montar(_ => Json("""[{"matricula":"000123","conversas":4}]"""));

        var r = await svc.AcessosAsync("producao", CancellationToken.None);

        Assert.Empty(hml.Requests);
        Assert.Equal("/rest/v1/rpc/sayuri_acessos", Assert.Single(prod.Requests).RequestUri!.AbsolutePath);
        Assert.Equal("{}", prod.Bodies[0]);
        Assert.Equal(4, r.Dados!.Value[0].GetProperty("conversas").GetInt32());
    }

    [Fact]
    public async Task Supabase500_DevolveIndisponivelComMensagem()
    {
        var (svc, _, _) = Montar(_ => Json("""{"message":"relation sayuri_evento does not exist"}""", HttpStatusCode.InternalServerError));

        var r = await svc.ConversasAsync("producao", De, Ate, CancellationToken.None);

        Assert.False(r.Disponivel);
        Assert.Equal("Não foi possível consultar as conversas agora.", r.Mensagem);
        Assert.Null(r.Dados);
        Assert.Contains(Registro.Linhas, l => l.Contains("500") && l.Contains("sayuri_conversas") && !l.Contains("does not exist"));
    }

    [Fact]
    public async Task FalhaDeRede_DevolveIndisponivelSemTextoDaExcecao()
    {
        var (svc, _, _) = Montar(_ => throw new HttpRequestException("chave-secreta vazou"));

        var r = await svc.ConversasAsync("producao", De, Ate, CancellationToken.None);

        Assert.False(r.Disponivel);
        Assert.DoesNotContain("chave-secreta", JsonSerializer.Serialize(r));
        Assert.DoesNotContain(Registro.Linhas, l => l.Contains("chave-secreta"));
        Assert.Contains(Registro.Linhas, l => l.Contains("HttpRequestException"));
    }

    [Fact]
    public async Task Timeout_DevolveIndisponivel()
    {
        var (svc, _, _) = Montar(_ => throw new TaskCanceledException());

        var r = await svc.MensagensAsync("producao", "x", De, Ate, CancellationToken.None);

        Assert.False(r.Disponivel);
    }

    [Fact]
    public async Task RespostaQueNaoEJson_DevolveIndisponivel()
    {
        var (svc, _, _) = Montar(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>proxy</html>") });

        var r = await svc.EventosContaAsync("producao", 5, CancellationToken.None);

        Assert.False(r.Disponivel);
        Assert.Null(r.Dados);
    }
}
