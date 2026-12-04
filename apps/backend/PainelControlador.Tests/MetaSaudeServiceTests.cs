using System.Net;
using System.Text.Json;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class MetaSaudeServiceTests
{
    private const string Token = "TOKEN-SECRETO";

    private static MetaOptions Opcoes() => new()
    {
        Token = Token,
        AppId = "APP1",
        Producao = new MetaAmbienteOptions { WabaId = "W1", PhoneNumberId = "P1" },
        Homolog = new MetaAmbienteOptions { WabaId = "W2", PhoneNumberId = "P2" },
    };

    private static MetaSaudeService Servico(FakeHttpHandler h, MetaOptions? o = null) =>
        new(new HttpClient(h) { BaseAddress = new Uri("https://graph.test/v27.0/") }, o ?? Opcoes());

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    private const string Conta = """{"id":"W","name":"Yakult RH","account_review_status":"APPROVED","business_verification_status":"verified","health_status":{"can_send_message":"AVAILABLE","entities":[]}}""";
    private const string Apps = """{"data":[{"whatsapp_business_api_data":{"id":"APP1","name":"Sayuri RH"}}]}""";
    private const string Voz = """{"entity_type":"PHONE_NUMBER","id":"P","can_send_message":"AVAILABLE","errors":[{"error_code":138024,"error_description":"SIP","possible_solution":"x"}]},{"entity_type":"APP","id":"A","can_send_message":"AVAILABLE","errors":[{"error_code":138025,"error_description":"SIP","possible_solution":"x"}]}""";

    private static string Numero(string podeEnviar = "AVAILABLE", string entidades = Voz) =>
        $$$"""{"id":"P","display_phone_number":"+55 11 96495-2376","verified_name":"Yakult","name_status":"APPROVED","status":"CONNECTED","quality_rating":"GREEN","messaging_limit_tier":"TIER_250","health_status":{"can_send_message":"{{{podeEnviar}}}","entities":[{{{entidades}}}]},"webhook_configuration":{"application":"https://n8n/webhook/prod","phone_number":"https://n8n/webhook/homolog"}}""";

    private static FakeHttpHandler Meta(Func<string, HttpResponseMessage?>? especial = null) => new()
    {
        Responder = req =>
        {
            var caminho = req.RequestUri!.AbsolutePath;
            var r = especial?.Invoke(caminho);
            if (r is not null) return r;
            if (caminho.EndsWith("/subscribed_apps")) return Json(Apps);
            if (caminho.Contains("/W")) return Json(Conta);
            return Json(Numero());
        },
    };

    private static string Erro(string entidade, int codigo, string descricao = "texto da meta", string solucao = "solucao da meta") =>
        $$$"""{"entity_type":"{{{entidade}}}","id":"X","can_send_message":"BLOCKED","errors":[{"error_code":{{{codigo}}},"error_description":"{{{descricao}}}","possible_solution":"{{{solucao}}}"}]}""";

    [Fact]
    public async Task TudoLiberado_ProducaoPodeEnviarSimSemProblemas()
    {
        var r = await Servico(Meta()).ConsultarAsync(CancellationToken.None);

        Assert.True(r.Configurado);
        Assert.True(r.Api.Respondeu);
        Assert.NotNull(r.Api.DuracaoMs);
        var p = r.Ambientes[0];
        Assert.Equal("producao", p.Ambiente);
        Assert.Equal("sim", p.PodeEnviar);
        Assert.Empty(p.Problemas);
        Assert.True(p.AppInscrito);
        Assert.Null(p.ErroConsulta);
        Assert.Equal("+55 11 96495-2376", p.Numero!.Telefone);
        Assert.Equal("250 conversas/dia", p.Numero.Limite);
        Assert.Equal("Yakult RH", p.Conta!.Nome);
        Assert.Equal("https://n8n/webhook/prod", p.Webhook!.App);
        Assert.Equal("https://n8n/webhook/homolog", p.Webhook.Numero);
        Assert.Equal("homolog", r.Ambientes[1].Ambiente);
        Assert.Equal(2, r.Ambientes.Count);
    }

    [Fact]
    public async Task ContaSemPagamento_BloqueadoComFraseEOQueFazer()
    {
        var h = Meta(c => c.EndsWith("/P1") ? Json(Numero("BLOCKED", Erro("WABA", 141006))) : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Equal("bloqueado", p.PodeEnviar);
        var x = Assert.Single(p.Problemas);
        Assert.Equal(141006, x.Codigo);
        Assert.Equal("Conta", x.Entidade);
        Assert.Equal("Conta sem forma de pagamento válida.", x.Mensagem);
        Assert.Contains("Cobrança e pagamentos", x.OQueFazer);
    }

    [Fact]
    public async Task CodigoDesconhecido_UsaTextoDaMeta()
    {
        var h = Meta(c => c.EndsWith("/P1") ? Json(Numero("LIMITED", Erro("PHONE_NUMBER", 999999))) : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Equal("limitado", p.PodeEnviar);
        var x = Assert.Single(p.Problemas);
        Assert.Equal("Número", x.Entidade);
        Assert.Equal("texto da meta", x.Mensagem);
        Assert.Equal("solucao da meta", x.OQueFazer);
    }

    [Fact]
    public async Task AppNaoInscrito_AppInscritoFalse()
    {
        var h = Meta(c => c.EndsWith("/W1/subscribed_apps") ? Json("""{"data":[{"whatsapp_business_api_data":{"id":"OUTRO"}}]}""") : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.False(p.AppInscrito);
    }

    [Fact]
    public async Task SemHealthStatus_PodeEnviarDesconhecido()
    {
        var h = Meta(c => c.EndsWith("/P1") ? Json("""{"id":"P","display_phone_number":"+55 11 96495-2376"}""") : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Equal("desconhecido", p.PodeEnviar);
        Assert.Equal("+55 11 96495-2376", p.Numero!.Telefone);
    }

    [Fact]
    public async Task ValorNovoDeCanSendMessage_PodeEnviarDesconhecido()
    {
        var h = Meta(c => c.EndsWith("/P1") ? Json(Numero("PAUSED")) : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Equal("desconhecido", p.PodeEnviar);
    }

    [Fact]
    public async Task TokenInvalido_ErroConsultaEApiRespondeu()
    {
        var h = new FakeHttpHandler { Responder = _ => Json("""{"error":{"message":"Invalid OAuth access token","type":"OAuthException","code":190}}""", HttpStatusCode.Unauthorized) };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.True(r.Api.Respondeu);
        Assert.Equal("Token da Meta inválido ou expirado.", r.Ambientes[0].ErroConsulta);
        Assert.Equal("desconhecido", r.Ambientes[0].PodeEnviar);
    }

    [Fact]
    public async Task TokenSemAcessoAConta_FraseDoCodigo100Subcodigo33()
    {
        var h = new FakeHttpHandler { Responder = _ => Json("""{"error":{"message":"Unsupported get request","code":100,"error_subcode":33}}""", HttpStatusCode.BadRequest) };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.Equal("O token do painel não enxerga esta conta.", r.Ambientes[0].ErroConsulta);
    }

    [Fact]
    public async Task ErroDesconhecidoDaGraph_UsaMensagemDaMeta()
    {
        var h = new FakeHttpHandler { Responder = _ => Json("""{"error":{"message":"Limite de chamadas atingido","code":4}}""", HttpStatusCode.BadRequest) };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.Equal("Limite de chamadas atingido", r.Ambientes[0].ErroConsulta);
    }

    [Fact]
    public async Task ProducaoFalhaHomologResponde_UmNaoDerrubaOOutro()
    {
        var h = Meta(c => c.Contains("W1") || c.Contains("P1") ? Json("""{"error":{"message":"x","code":190}}""", HttpStatusCode.Unauthorized) : null);

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.NotNull(r.Ambientes[0].ErroConsulta);
        Assert.Null(r.Ambientes[1].ErroConsulta);
        Assert.Equal("sim", r.Ambientes[1].PodeEnviar);
    }

    [Fact]
    public async Task ContaFalhaNumeroResponde_MantemNumeroEMarcaErro()
    {
        var h = Meta(c => c.EndsWith("/W1") ? Json("""{"error":{"message":"falhou a conta","code":2}}""", HttpStatusCode.InternalServerError) : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.NotNull(p.Numero);
        Assert.Null(p.Conta);
        Assert.Equal("falhou a conta", p.ErroConsulta);
        Assert.Equal("sim", p.PodeEnviar);
    }

    [Fact]
    public async Task MetaNaoResponde_ApiNaoRespondeuComFraseFixa()
    {
        var h = new FakeHttpHandler { Responder = _ => throw new TaskCanceledException("timeout") };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.False(r.Api.Respondeu);
        Assert.Equal("A Meta não respondeu em 10 segundos.", r.Ambientes[0].ErroConsulta);
        Assert.Equal("desconhecido", r.Ambientes[0].PodeEnviar);
    }

    [Fact]
    public async Task FalhaDeRede_FraseFixaSemTextoDaExcecao()
    {
        var h = new FakeHttpHandler { Responder = _ => throw new HttpRequestException($"Bearer {Token} vazou") };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.False(r.Api.Respondeu);
        Assert.Equal("Não foi possível conectar à Meta.", r.Ambientes[0].ErroConsulta);
        Assert.DoesNotContain(Token, JsonSerializer.Serialize(r));
    }

    [Fact]
    public async Task RespostaQueNaoEJson_ErroConsultaSemQuebrar()
    {
        var h = new FakeHttpHandler { Responder = _ => new HttpResponseMessage(HttpStatusCode.BadGateway) { Content = new StringContent("<html>502</html>") } };

        var r = await Servico(h).ConsultarAsync(CancellationToken.None);

        Assert.True(r.Api.Respondeu);
        Assert.Equal("A Meta respondeu 502 sem detalhes.", r.Ambientes[0].ErroConsulta);
    }

    [Fact]
    public async Task NumeroFalhaContaResponde_MantemContaEAppInscrito()
    {
        var h = Meta(c => c.EndsWith("/P1") ? Json("""{"error":{"message":"falhou o numero","code":2}}""", HttpStatusCode.InternalServerError) : null);

        var p = (await Servico(h).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Null(p.Numero);
        Assert.Equal("Yakult RH", p.Conta!.Nome);
        Assert.True(p.AppInscrito);
        Assert.Equal("falhou o numero", p.ErroConsulta);
        Assert.Equal("desconhecido", p.PodeEnviar);
    }

    [Fact]
    public async Task SemAppIdConfigurado_AppInscritoDesconhecido()
    {
        var o = Opcoes();
        o.AppId = "";

        var p = (await Servico(Meta(), o).ConsultarAsync(CancellationToken.None)).Ambientes[0];

        Assert.Null(p.AppInscrito);
    }

    [Theory]
    [InlineData("", "https://graph.facebook.com/v27.0/")]
    [InlineData("   ", "https://graph.facebook.com/v27.0/")]
    [InlineData("nao-e-url", "https://graph.facebook.com/v27.0/")]
    [InlineData("ftp://graph.test/v1", "https://graph.facebook.com/v27.0/")]
    [InlineData("https://graph.test/v30.0", "https://graph.test/v30.0/")]
    [InlineData("https://graph.test/v30.0/", "https://graph.test/v30.0/")]
    public void BaseAddress_UrlInvalidaCaiNoPadrao(string graphUrl, string esperado)
    {
        Assert.Equal(esperado, new MetaOptions { GraphUrl = graphUrl }.BaseAddress.ToString());
    }

    [Fact]
    public async Task SemToken_NaoChamaAMetaEInformaNaoConfigurado()
    {
        var h = Meta();
        var o = Opcoes();
        o.Token = " ";

        var r = await Servico(h, o).ConsultarAsync(CancellationToken.None);

        Assert.False(r.Configurado);
        Assert.Empty(h.Requests);
        Assert.False(r.Api.Respondeu);
        Assert.Equal("Integração com a Meta não configurada.", r.Api.Mensagem);
        Assert.All(r.Ambientes, a => Assert.Equal("desconhecido", a.PodeEnviar));
        Assert.Equal(2, r.Ambientes.Count);
    }

    [Fact]
    public async Task HomologSemIds_NaoChamaEInformaNaoConfigurado()
    {
        var h = Meta();
        var o = Opcoes();
        o.Homolog = new MetaAmbienteOptions();

        var r = await Servico(h, o).ConsultarAsync(CancellationToken.None);

        Assert.DoesNotContain(h.Requests, q => q.RequestUri!.AbsolutePath.Contains("W2") || q.RequestUri.AbsolutePath.Contains("P2"));
        Assert.Equal("Ambiente não configurado no painel.", r.Ambientes[1].ErroConsulta);
        Assert.Equal("sim", r.Ambientes[0].PodeEnviar);
    }
}
