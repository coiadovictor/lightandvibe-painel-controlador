using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class MetaPerfilServiceTests
{
    private const string Token = "TOKEN-SECRETO";
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];

    private sealed class RegistroFake : ILogger<MetaPerfilService>
    {
        public List<string> Linhas { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => Linhas.Add(formatter(state, exception));
    }

    private sealed record Montagem(MetaPerfilService Svc, FakeHttpHandler Meta, FakeHttpHandler Banco, RegistroFake Log)
    {
        public List<HttpRequestMessage> Posts => Meta.Requests.Where(r => r.Method == HttpMethod.Post).ToList();
        public string CorpoDoPost(int i = 0) => Meta.Bodies[Meta.Requests.IndexOf(Posts[i])];
    }

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    private const string PerfilAtual = """{"data":[{"about":"A","description":"Desc","address":"Rua 1","email":"rh@x.com","websites":["https://a.com"],"vertical":"OTHER","profile_picture_url":"https://foto/1","messaging_product":"whatsapp"}]}""";
    private const string Numero = """{"display_phone_number":"+55 11 3281-9873","verified_name":"Yakult","name_status":"APPROVED","id":"P2"}""";

    private static Montagem Montar(Func<HttpRequestMessage, HttpResponseMessage>? meta = null, Func<HttpRequestMessage, HttpResponseMessage>? banco = null, MetaOptions? opcoes = null)
    {
        var hMeta = new FakeHttpHandler
        {
            Responder = meta ?? (r => r.Method == HttpMethod.Get
                ? Json(r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile") ? PerfilAtual : Numero)
                : Json("""{"success":true}""")),
        };
        var hBanco = new FakeHttpHandler { Responder = banco ?? (_ => Json("1")) };
        var o = opcoes ?? new MetaOptions
        {
            Token = Token,
            AppId = "APP1",
            Producao = new MetaAmbienteOptions { WabaId = "W1", PhoneNumberId = "P1" },
            Homolog = new MetaAmbienteOptions { WabaId = "W2", PhoneNumberId = "P2" },
        };
        var log = new RegistroFake();
        var svc = new MetaPerfilService(
            new HttpClient(hMeta) { BaseAddress = new Uri("https://graph.test/v27.0/") },
            o,
            new SupabaseRestClient(new HttpClient(hBanco) { BaseAddress = new Uri("https://supabase.local/rest/v1/") }),
            log);
        return new Montagem(svc, hMeta, hBanco, log);
    }

    private static MetaPerfilAlteracao So(string? recado = null, string? descricao = null, string? endereco = null, string? email = null, string[]? sites = null, string? categoria = null) =>
        new(recado, descricao, endereco, email, sites, categoria);

    [Fact]
    public async Task Ler_JuntaPerfilENumeroDoAmbiente()
    {
        var m = Montar();

        var r = await m.Svc.LerAsync("homolog", CancellationToken.None);

        Assert.True(r.Ok);
        Assert.All(m.Meta.Requests, q => Assert.StartsWith("/v27.0/P2", q.RequestUri!.AbsolutePath));
        Assert.Equal(2, m.Meta.Requests.Count);
        Assert.Equal("A", r.Perfil!.Recado);
        Assert.Equal("Desc", r.Perfil.Descricao);
        Assert.Equal(["https://a.com"], r.Perfil.Sites);
        Assert.Equal("OTHER", r.Perfil.Categoria);
        Assert.Equal("https://foto/1", r.Perfil.FotoUrl);
        Assert.Equal("+55 11 3281-9873", r.Perfil.Numero);
        Assert.Equal("Yakult", r.Perfil.NomeExibicao);
        Assert.Equal("APPROVED", r.Perfil.SituacaoNome);
    }

    [Fact]
    public async Task Ler_PerfilVazioNaMeta_DevolveCamposVazios()
    {
        var m = Montar(r => Json(r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile") ? """{"data":[{"messaging_product":"whatsapp"}]}""" : Numero));

        var r = await m.Svc.LerAsync("producao", CancellationToken.None);

        Assert.True(r.Ok);
        Assert.Null(r.Perfil!.Recado);
        Assert.Empty(r.Perfil.Sites);
    }

    [Fact]
    public async Task Alterar_EnviaSoOsCamposQueMudaram()
    {
        var m = Montar();

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B", descricao: "Desc", sites: ["https://a.com"]), CancellationToken.None);

        Assert.True(r.Ok);
        var post = Assert.Single(m.Posts);
        Assert.Equal("/v27.0/P2/whatsapp_business_profile", post.RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(m.CorpoDoPost());
        Assert.Equal("whatsapp", corpo.RootElement.GetProperty("messaging_product").GetString());
        Assert.Equal("B", corpo.RootElement.GetProperty("about").GetString());
        Assert.False(corpo.RootElement.TryGetProperty("description", out _));
        Assert.False(corpo.RootElement.TryGetProperty("websites", out _));
    }

    [Fact]
    public async Task Alterar_SemMudancaReal_NaoChamaAMetaNemOHistorico()
    {
        var m = Montar();

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "  A ", email: "rh@x.com"), CancellationToken.None);

        Assert.True(r.Ok);
        Assert.Empty(m.Posts);
        Assert.Empty(m.Banco.Requests);
    }

    [Fact]
    public async Task Alterar_GravaHistoricoComUsuarioAnteriorENovo()
    {
        var m = Montar();

        var r = await m.Svc.AlterarAsync("producao", "marcelo", So(recado: "B", sites: ["https://a.com", "https://b.com"]), CancellationToken.None);

        Assert.True(r.HistoricoGravado);
        var req = Assert.Single(m.Banco.Requests);
        Assert.Equal("/rest/v1/rpc/painel_perfil_registrar", req.RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(m.Banco.Bodies[0]);
        Assert.Equal("marcelo", corpo.RootElement.GetProperty("p_usuario").GetString());
        Assert.Equal("producao", corpo.RootElement.GetProperty("p_ambiente").GetString());
        var itens = corpo.RootElement.GetProperty("p_alteracoes").EnumerateArray().ToList();
        Assert.Equal(2, itens.Count);
        Assert.Equal("recado", itens[0].GetProperty("campo").GetString());
        Assert.Equal("A", itens[0].GetProperty("anterior").GetString());
        Assert.Equal("B", itens[0].GetProperty("novo").GetString());
        Assert.Equal("sites", itens[1].GetProperty("campo").GetString());
        Assert.Equal("https://a.com https://b.com", itens[1].GetProperty("novo").GetString());
    }

    [Fact]
    public async Task Alterar_MetaRecusa_NaoGravaHistorico()
    {
        var m = Montar(r => r.Method == HttpMethod.Get
            ? Json(r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile") ? PerfilAtual : Numero)
            : Json("""{"error":{"message":"(#100) Param about is invalid","code":100}}""", HttpStatusCode.BadRequest));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B"), CancellationToken.None);

        Assert.False(r.Ok);
        Assert.Contains("Param about is invalid", r.Mensagem);
        Assert.Empty(m.Banco.Requests);
    }

    [Fact]
    public async Task Alterar_HistoricoFalha_DevolveOkComAviso()
    {
        var m = Montar(banco: _ => Json("""{"message":"relation does not exist"}""", HttpStatusCode.NotFound));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B"), CancellationToken.None);

        Assert.True(r.Ok);
        Assert.False(r.HistoricoGravado);
        Assert.Contains(m.Log.Linhas, l => l.Contains("painel_perfil_registrar"));
    }

    [Fact]
    public async Task Alterar_PedidoCanceladoDepoisDeAMetaAceitar_AindaGravaHistorico()
    {
        using var cts = new CancellationTokenSource();
        var m = Montar(r =>
        {
            if (r.Method == HttpMethod.Get) return Json(r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile") ? PerfilAtual : Numero);
            cts.Cancel();
            return Json("""{"success":true}""");
        });

        var r = await m.Svc.AlterarAsync("producao", "victor", So(recado: "B"), cts.Token);

        Assert.True(r.Ok);
        Assert.True(r.HistoricoGravado);
        Assert.Single(m.Banco.Requests);
    }

    [Fact]
    public async Task Foto_PedidoCanceladoDepoisDeAMetaAceitar_AindaGravaHistorico()
    {
        using var cts = new CancellationTokenSource();
        var m = Montar(r =>
        {
            if (r.Method == HttpMethod.Post && r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile")) cts.Cancel();
            return MetaComUpload()(r);
        });

        var r = await m.Svc.TrocarFotoAsync("producao", "victor", "x.png", Png, cts.Token);

        Assert.True(r.Ok);
        Assert.Single(m.Banco.Requests);
    }

    [Fact]
    public async Task Alterar_HistoricoEstouraErroInesperado_DevolveOkComAvisoELogSemToken()
    {
        var m = Montar(banco: _ => throw new InvalidOperationException("falha interna " + Token));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B"), CancellationToken.None);

        Assert.True(r.Ok);
        Assert.False(r.HistoricoGravado);
        Assert.Contains(m.Log.Linhas, l => l.Contains("painel_perfil_registrar") && l.Contains("recado") && !l.Contains(Token));
    }

    [Fact]
    public async Task Alterar_BancoNaoGravouNenhumaLinha_AvisaQueNaoFicouRegistrado()
    {
        var m = Montar(banco: _ => Json("0"));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B"), CancellationToken.None);

        Assert.True(r.Ok);
        Assert.False(r.HistoricoGravado);
    }

    [Fact]
    public async Task Alterar_EspacoSobrandoNoValorDaMeta_NaoContaComoMudanca()
    {
        var m = Montar(r => Json(r.RequestUri!.AbsolutePath.EndsWith("whatsapp_business_profile") ? """{"data":[{"about":"A  ","description":" Desc"}]}""" : Numero));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "A", descricao: "Desc"), CancellationToken.None);

        Assert.True(r.Ok);
        Assert.Empty(m.Posts);
    }

    public static IEnumerable<object[]> Invalidos() =>
    [
        [So(recado: " ")],
        [So(recado: new string('x', 140))],
        [So(descricao: new string('x', 513))],
        [So(endereco: new string('x', 257))],
        [So(email: "sem-arroba")],
        [So(email: new string('a', 125) + "@x.co")],
        [So(sites: ["https://a.com", "https://b.com", "https://c.com"])],
        [So(sites: ["a.com"])],
        [So(sites: ["https://" + new string('a', 250) + ".com"])],
        [So(categoria: "INDUSTRY")],
    ];

    [Theory]
    [MemberData(nameof(Invalidos))]
    public async Task Alterar_ValidaLimitesAntesDeChamarAMeta(MetaPerfilAlteracao alteracao)
    {
        var m = Montar();

        var r = await m.Svc.AlterarAsync("homolog", "victor", alteracao, CancellationToken.None);

        Assert.False(r.Ok);
        Assert.False(string.IsNullOrWhiteSpace(r.Mensagem));
        Assert.Empty(m.Meta.Requests);
        Assert.Empty(m.Banco.Requests);
    }

    [Fact]
    public async Task Alterar_PermiteLimparCamposOpcionais()
    {
        var m = Montar();

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(descricao: "", sites: [], categoria: ""), CancellationToken.None);

        Assert.True(r.Ok);
        using var corpo = JsonDocument.Parse(m.CorpoDoPost());
        Assert.Equal("", corpo.RootElement.GetProperty("description").GetString());
        Assert.Equal(0, corpo.RootElement.GetProperty("websites").GetArrayLength());
        Assert.Equal("", corpo.RootElement.GetProperty("vertical").GetString());
    }

    [Fact]
    public async Task SemToken_NaoChamaAMeta()
    {
        var m = Montar(opcoes: new MetaOptions { Homolog = new MetaAmbienteOptions { WabaId = "W2", PhoneNumberId = "P2" } });

        var r = await m.Svc.LerAsync("homolog", CancellationToken.None);

        Assert.False(r.Ok);
        Assert.Empty(m.Meta.Requests);
    }

    [Fact]
    public async Task Erro_NaoVazaOToken()
    {
        var m = Montar(_ => Json("{\"error\":{\"message\":\"Invalid OAuth access token " + Token + "\",\"code\":1}}", HttpStatusCode.BadRequest));

        var r = await m.Svc.LerAsync("homolog", CancellationToken.None);

        Assert.False(r.Ok);
        Assert.DoesNotContain(Token, r.Mensagem);
        Assert.DoesNotContain(m.Log.Linhas, l => l.Contains(Token));
    }

    [Fact]
    public async Task FalhaDeRede_DevolveMensagemSemExcecao()
    {
        var m = Montar(_ => throw new HttpRequestException("falhou " + Token));

        var r = await m.Svc.AlterarAsync("homolog", "victor", So(recado: "B"), CancellationToken.None);

        Assert.False(r.Ok);
        Assert.DoesNotContain(Token, r.Mensagem);
    }

    private static Func<HttpRequestMessage, HttpResponseMessage> MetaComUpload() => r =>
    {
        var caminho = r.RequestUri!.AbsolutePath;
        if (r.Method == HttpMethod.Get) return Json(caminho.EndsWith("whatsapp_business_profile") ? PerfilAtual : Numero);
        if (caminho.EndsWith("/uploads")) return Json("""{"id":"upload:SESSAO"}""");
        if (caminho.Contains("upload:SESSAO")) return Json("""{"h":"HANDLE-1"}""");
        return Json("""{"success":true}""");
    };

    [Fact]
    public async Task Foto_FazAsDuasEtapasEAplicaOHandle()
    {
        var m = Montar(MetaComUpload());

        var r = await m.Svc.TrocarFotoAsync("homolog", "victor", "sayuri.png", Png, CancellationToken.None);

        Assert.True(r.Ok);
        Assert.Equal(3, m.Posts.Count);
        Assert.Equal("/v27.0/APP1/uploads", m.Posts[0].RequestUri!.AbsolutePath);
        Assert.Contains($"file_length={Png.Length}", m.Posts[0].RequestUri!.Query);
        Assert.Contains("file_type=image%2Fpng", m.Posts[0].RequestUri!.Query);
        Assert.Equal("/v27.0/upload:SESSAO", m.Posts[1].RequestUri!.AbsolutePath);
        Assert.Equal("OAuth", m.Posts[1].Headers.Authorization!.Scheme);
        Assert.Equal("0", m.Posts[1].Headers.GetValues("file_offset").Single());
        Assert.Equal("/v27.0/P2/whatsapp_business_profile", m.Posts[2].RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(m.CorpoDoPost(2));
        Assert.Equal("HANDLE-1", corpo.RootElement.GetProperty("profile_picture_handle").GetString());
    }

    [Fact]
    public async Task Foto_GravaHistoricoComNomeTamanhoEHash()
    {
        var m = Montar(MetaComUpload());

        await m.Svc.TrocarFotoAsync("producao", "victor", "C:\\fotos\\sayuri.png", Png, CancellationToken.None);

        using var corpo = JsonDocument.Parse(m.Banco.Bodies[0]);
        var item = corpo.RootElement.GetProperty("p_alteracoes")[0];
        Assert.Equal("foto", item.GetProperty("campo").GetString());
        var novo = item.GetProperty("novo").GetString()!;
        Assert.Contains("sayuri.png", novo);
        Assert.DoesNotContain("fotos", novo);
        Assert.Contains($"{Png.Length} bytes", novo);
        Assert.Contains(Convert.ToHexString(SHA256.HashData(Png)).ToLowerInvariant(), novo);
    }

    public static IEnumerable<object[]> FotosInvalidas() =>
    [
        ["x.png", "isto nao e imagem"u8.ToArray()],
        ["x.png", Array.Empty<byte>()],
        ["x.jpg", new byte[5 * 1024 * 1024 + 1].Select((_, i) => (byte)(i < 3 ? (i == 1 ? 0xD8 : 0xFF) : 0)).ToArray()],
    ];

    [Theory]
    [MemberData(nameof(FotosInvalidas))]
    public async Task Foto_Invalida_RecusadaSemChamarAMeta(string nome, byte[] conteudo)
    {
        var m = Montar(MetaComUpload());

        var r = await m.Svc.TrocarFotoAsync("homolog", "victor", nome, conteudo, CancellationToken.None);

        Assert.False(r.Ok);
        Assert.Empty(m.Meta.Requests);
    }

    [Fact]
    public async Task Foto_SemAppId_DevolveMensagemClara()
    {
        var m = Montar(MetaComUpload(), opcoes: new MetaOptions { Token = Token, Homolog = new MetaAmbienteOptions { WabaId = "W2", PhoneNumberId = "P2" } });

        var r = await m.Svc.TrocarFotoAsync("homolog", "victor", "x.png", Png, CancellationToken.None);

        Assert.False(r.Ok);
        Assert.Contains("AppId", r.Mensagem);
        Assert.Empty(m.Posts);
    }

    [Fact]
    public async Task Foto_EnvioRecusado_NaoAplicaNemGravaHistorico()
    {
        var m = Montar(r => r.RequestUri!.AbsolutePath.EndsWith("/uploads") ? Json("""{"error":{"message":"sem permissao","code":200}}""", HttpStatusCode.Forbidden) : MetaComUpload()(r));

        var r = await m.Svc.TrocarFotoAsync("homolog", "victor", "x.png", Png, CancellationToken.None);

        Assert.False(r.Ok);
        Assert.Single(m.Posts);
        Assert.Empty(m.Banco.Requests);
    }

    [Fact]
    public async Task Historico_LeDoBancoComAmbienteELimite()
    {
        var m = Montar(banco: _ => Json("""[{"usuario":"victor","campo":"recado"}]"""));

        var r = await m.Svc.HistoricoAsync("homolog", 30, CancellationToken.None);

        Assert.Equal("/rest/v1/rpc/painel_perfil_historico", m.Banco.Requests[0].RequestUri!.AbsolutePath);
        using var corpo = JsonDocument.Parse(m.Banco.Bodies[0]);
        Assert.Equal("homolog", corpo.RootElement.GetProperty("p_ambiente").GetString());
        Assert.Equal(30, corpo.RootElement.GetProperty("p_limite").GetInt32());
        Assert.Equal("victor", r!.Value[0].GetProperty("usuario").GetString());
    }

    [Fact]
    public async Task Historico_BancoIndisponivel_DevolveNulo()
    {
        var m = Montar(banco: _ => Json("{}", HttpStatusCode.InternalServerError));

        Assert.Null(await m.Svc.HistoricoAsync("homolog", 30, CancellationToken.None));
    }
}
