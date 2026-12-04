using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Controllers;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class SayuriControllerTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;
    public SayuriControllerTests(CustomWebApplicationFactory factory) => _factory = factory;

    private static readonly DateTimeOffset De = new(2026, 12, 4, 0, 0, 0, TimeSpan.Zero);

    private sealed class Fake : ISayuriService
    {
        public int Chamadas;
        public string? Ambiente;
        private SayuriResultado Ok() { Chamadas++; return new SayuriResultado(true, null, JsonDocument.Parse("[]").RootElement); }
        public Task<SayuriResultado> ConversasAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct) { Ambiente = ambiente; return Task.FromResult(Ok()); }
        public Task<SayuriResultado> MensagensAsync(string ambiente, string celular, DateTimeOffset de, DateTimeOffset ate, CancellationToken ct) { Ambiente = ambiente; return Task.FromResult(Ok()); }
        public Task<SayuriResultado> EventosContaAsync(string ambiente, int limite, CancellationToken ct) { Ambiente = ambiente; return Task.FromResult(Ok()); }
        public Task<SayuriResultado> AcessosAsync(string ambiente, CancellationToken ct) { Ambiente = ambiente; return Task.FromResult(Ok()); }
        public string? Setor = "nao-chamado";
        public Task<SayuriResultado> RelatorioAsync(string ambiente, DateTimeOffset de, DateTimeOffset ate, string? setor, CancellationToken ct) { Ambiente = ambiente; Setor = setor; return Task.FromResult(Ok()); }
    }

    [Theory]
    [InlineData("teste")]
    [InlineData("")]
    [InlineData(null)]
    public async Task AmbienteInvalido_400(string? ambiente)
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Conversas(ambiente, De, De.AddDays(1), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task DatasInvertidas_400()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Conversas("producao", De, De, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task DatasAusentes_400()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Conversas("producao", null, De, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Conversas_AceitaDeJunhoADezembro()
    {
        var fake = new Fake();
        var junho = new DateTimeOffset(2026, 6, 1, 0, 0, 0, TimeSpan.FromHours(-3));

        var r = await new SayuriController(fake).Conversas("producao", junho, junho.AddMonths(7), CancellationToken.None);

        Assert.IsType<OkObjectResult>(r);
        Assert.Equal(1, fake.Chamadas);
    }

    [Fact]
    public async Task IntervaloMaiorQue366Dias_400()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Conversas("producao", De, De.AddDays(367), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task CelularVazio_400(string? celular)
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Mensagens("producao", celular, De, De.AddDays(1), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Conversas_Ok200ComResultadoDoServico()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Conversas("homolog", De, De.AddDays(92), CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(r);
        Assert.True(Assert.IsType<SayuriResultado>(ok.Value).Disponivel);
        Assert.Equal("homolog", fake.Ambiente);
    }

    [Theory]
    [InlineData(0, 20)]
    [InlineData(-3, 20)]
    [InlineData(500, 100)]
    [InlineData(7, 7)]
    public void LimiteDosEventosFicaEntre1E100(int pedido, int esperado)
    {
        Assert.Equal(esperado, SayuriController.Limite(pedido));
    }

    [Fact]
    public async Task Relatorio_AceitaAte366Dias()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Relatorio("producao", De, De.AddDays(366), "  RECURSOS HUMANOS ", CancellationToken.None);

        Assert.IsType<OkObjectResult>(r);
        Assert.Equal("RECURSOS HUMANOS", fake.Setor);
    }

    [Fact]
    public async Task Relatorio_SetorVazioViraNulo()
    {
        var fake = new Fake();

        await new SayuriController(fake).Relatorio("producao", De, De.AddDays(30), "  ", CancellationToken.None);

        Assert.Null(fake.Setor);
    }

    [Theory]
    [InlineData("x", 30)]
    [InlineData("producao", 367)]
    [InlineData("producao", 0)]
    public async Task Relatorio_EntradaInvalida_400(string ambiente, int dias)
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Relatorio(ambiente, De, De.AddDays(dias), null, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task Acessos_ConsultaOAmbientePedido()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Acessos("homolog", CancellationToken.None);

        Assert.IsType<OkObjectResult>(r);
        Assert.Equal("homolog", fake.Ambiente);
    }

    [Theory]
    [InlineData("x")]
    [InlineData(null)]
    public async Task Acessos_AmbienteInvalido_400(string? ambiente)
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).Acessos(ambiente, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task EventosConta_AmbienteInvalido_400()
    {
        var fake = new Fake();

        var r = await new SayuriController(fake).EventosConta("x", 20, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Equal(0, fake.Chamadas);
    }

    [Fact]
    public async Task SemLogin_401()
    {
        var resp = await _factory.CreateClient().GetAsync("/api/sayuri/conversas?ambiente=producao&de=2026-12-04T00:00:00Z&ate=2026-12-05T00:00:00Z");

        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }
}
