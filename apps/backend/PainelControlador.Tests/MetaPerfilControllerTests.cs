using System.Net;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Controllers;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class MetaPerfilControllerTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;
    public MetaPerfilControllerTests(CustomWebApplicationFactory factory) => _factory = factory;

    private sealed class Fake : IMetaPerfilService
    {
        public int Chamadas;
        public string? Ambiente, Usuario, Arquivo;
        public int Limite, Bytes;
        private static readonly MetaPerfilResultado Bom = new(true, null, null);
        public Task<MetaPerfilResultado> LerAsync(string ambiente, CancellationToken ct) { Chamadas++; Ambiente = ambiente; return Task.FromResult(Bom); }
        public Task<MetaPerfilResultado> AlterarAsync(string ambiente, string usuario, MetaPerfilAlteracao alteracao, CancellationToken ct) { Chamadas++; Ambiente = ambiente; Usuario = usuario; return Task.FromResult(Bom); }
        public Task<MetaPerfilResultado> TrocarFotoAsync(string ambiente, string usuario, string nomeArquivo, byte[] conteudo, CancellationToken ct) { Chamadas++; Ambiente = ambiente; Usuario = usuario; Arquivo = nomeArquivo; Bytes = conteudo.Length; return Task.FromResult(Bom); }
        public Task<JsonElement?> HistoricoAsync(string ambiente, int limite, CancellationToken ct) { Chamadas++; Ambiente = ambiente; Limite = limite; return Task.FromResult<JsonElement?>(JsonDocument.Parse("[]").RootElement); }
    }

    private static MetaPerfilController Controle(Fake fake, string? usuario = "victor")
    {
        var identidade = usuario is null ? new ClaimsIdentity() : new ClaimsIdentity([new Claim(ClaimTypes.Name, usuario)], "teste");
        return new MetaPerfilController(fake) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identidade) } } };
    }

    private static readonly MetaPerfilAlteracao Mudanca = new("B", null, null, null, null, null);

    [Theory]
    [InlineData("teste")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("PRODUCAO")]
    public async Task AmbienteInvalido_400EmTodasAsRotas(string? ambiente)
    {
        var fake = new Fake();
        var c = Controle(fake);
        var arquivo = new FormFile(new MemoryStream([1, 2, 3]), 0, 3, "arquivo", "x.png");

        Assert.IsType<BadRequestObjectResult>(await c.Ler(ambiente, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await c.Alterar(ambiente, Mudanca, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await c.Foto(ambiente, arquivo, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await c.Historico(ambiente, 50, CancellationToken.None));
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Alterar_UsaOUsuarioLogado()
    {
        var fake = new Fake();

        var r = await Controle(fake, "marcelo").Alterar("producao", Mudanca, CancellationToken.None);

        Assert.IsType<OkObjectResult>(r);
        Assert.Equal("marcelo", fake.Usuario);
        Assert.Equal("producao", fake.Ambiente);
    }

    [Fact]
    public async Task Alterar_SemNomeDeUsuario_401()
    {
        var fake = new Fake();

        var r = await Controle(fake, null).Alterar("producao", Mudanca, CancellationToken.None);

        Assert.IsType<UnauthorizedResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Alterar_SemCorpo_400()
    {
        var fake = new Fake();

        Assert.IsType<BadRequestObjectResult>(await Controle(fake).Alterar("producao", null, CancellationToken.None));
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Foto_RepassaNomeEConteudo()
    {
        var fake = new Fake();
        var arquivo = new FormFile(new MemoryStream([1, 2, 3, 4]), 0, 4, "arquivo", "sayuri.png");

        var r = await Controle(fake).Foto("homolog", arquivo, CancellationToken.None);

        Assert.IsType<OkObjectResult>(r);
        Assert.Equal("sayuri.png", fake.Arquivo);
        Assert.Equal(4, fake.Bytes);
        Assert.Equal("victor", fake.Usuario);
    }

    [Fact]
    public async Task Foto_SemArquivoOuGrandeDemais_400()
    {
        var fake = new Fake();
        var grande = new FormFile(Stream.Null, 0, 6 * 1024 * 1024 + 1, "arquivo", "x.png");

        Assert.IsType<BadRequestObjectResult>(await Controle(fake).Foto("homolog", null, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await Controle(fake).Foto("homolog", grande, CancellationToken.None));
        Assert.Equal(0, fake.Chamadas);
    }

    [Theory]
    [InlineData(0, 50)]
    [InlineData(-3, 50)]
    [InlineData(30, 30)]
    [InlineData(999, 200)]
    public async Task Historico_LimiteEntre1E200(int pedido, int esperado)
    {
        var fake = new Fake();

        await Controle(fake).Historico("homolog", pedido, CancellationToken.None);

        Assert.Equal(esperado, fake.Limite);
    }

    [Theory]
    [InlineData("GET", "/api/meta/perfil?ambiente=producao")]
    [InlineData("PUT", "/api/meta/perfil?ambiente=producao")]
    [InlineData("POST", "/api/meta/perfil/foto?ambiente=producao")]
    [InlineData("GET", "/api/meta/perfil/historico?ambiente=producao")]
    public async Task SemLogin_401(string metodo, string rota)
    {
        var resp = await _factory.CreateClient().SendAsync(new HttpRequestMessage(new HttpMethod(metodo), rota));

        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }
}
