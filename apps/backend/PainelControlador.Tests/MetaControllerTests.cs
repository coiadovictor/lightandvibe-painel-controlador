using System.Net;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Controllers;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;
using Xunit;

namespace PainelControlador.Tests;

public class MetaControllerTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;
    public MetaControllerTests(CustomWebApplicationFactory factory) => _factory = factory;

    private sealed class MetaFake(MetaConsulta consulta) : IMetaSaudeService
    {
        public Task<MetaConsulta> ConsultarAsync(CancellationToken ct) => Task.FromResult(consulta);
    }

    private sealed class N8nFake(OperacaoN8nDto operacao) : IN8nDbService
    {
        public Task<LogStatsDto> GetLogStatsAsync(CancellationToken ct) => Task.FromResult(new LogStatsDto(0, 0, 0, 0, 0, 0, 0, []));
        public Task<List<LogEntryN8nDto>> GetRecentMessagesAsync(int limit, CancellationToken ct, string? sessionId = null) => Task.FromResult(new List<LogEntryN8nDto>());
        public Task<OperacaoN8nDto> GetOperacaoAsync(CancellationToken ct) => Task.FromResult(operacao);
    }

    private sealed class N8nTravado : IN8nDbService
    {
        public Task<LogStatsDto> GetLogStatsAsync(CancellationToken ct) => Task.FromResult(new LogStatsDto(0, 0, 0, 0, 0, 0, 0, []));
        public Task<List<LogEntryN8nDto>> GetRecentMessagesAsync(int limit, CancellationToken ct, string? sessionId = null) => Task.FromResult(new List<LogEntryN8nDto>());
        public async Task<OperacaoN8nDto> GetOperacaoAsync(CancellationToken ct)
        {
            await Task.Delay(Timeout.Infinite, ct);
            return new OperacaoN8nDto(true, null, 0, null);
        }
    }

    [Fact]
    public async Task Saude_JuntaMetaEOperacaoEm200()
    {
        var consulta = new MetaConsulta(true, new MetaApiDto(true, 12, null),
            [new MetaAmbienteDto("producao", "desconhecido", null, null, [], null, null, "Token da Meta inválido ou expirado.")]);
        var operacao = new OperacaoN8nDto(true, DateTime.UtcNow, 0, null);
        var ctrl = new MetaController(new MetaFake(consulta), new N8nFake(operacao));

        var ok = Assert.IsType<OkObjectResult>(await ctrl.Saude(CancellationToken.None));

        var dto = Assert.IsType<MetaSaudeDto>(ok.Value);
        Assert.True(dto.Configurado);
        Assert.Same(consulta.Api, dto.Api);
        Assert.Same(consulta.Ambientes, dto.Ambientes);
        Assert.Same(operacao, dto.Operacao);
    }

    [Fact]
    public async Task Saude_N8nTravadoNaoSeguraOResultadoDaMeta()
    {
        var consulta = new MetaConsulta(true, new MetaApiDto(true, 12, null), []);
        var ctrl = new MetaController(new MetaFake(consulta), new N8nTravado(), TimeSpan.FromMilliseconds(100));

        var ok = Assert.IsType<OkObjectResult>(await ctrl.Saude(CancellationToken.None));

        var dto = Assert.IsType<MetaSaudeDto>(ok.Value);
        Assert.Same(consulta.Api, dto.Api);
        Assert.Null(dto.Operacao.FluxoAtivo);
        Assert.Equal("O n8n não respondeu a tempo.", dto.Operacao.ErroConsulta);
    }

    [Fact]
    public async Task Saude_SemLoginDevolve401()
    {
        var resp = await _factory.CreateClient().GetAsync("/api/meta/saude");

        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }
}
