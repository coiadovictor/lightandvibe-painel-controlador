using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;

namespace PainelControlador.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/meta")]
public class MetaController(IMetaSaudeService meta, IN8nDbService n8n, TimeSpan? limiteOperacao = null) : ControllerBase
{
    private readonly TimeSpan _limiteOperacao = limiteOperacao ?? TimeSpan.FromSeconds(8);

    [HttpGet("saude")]
    public async Task<IActionResult> Saude(CancellationToken ct)
    {
        var consulta = meta.ConsultarAsync(ct);
        var operacao = await OperacaoAsync(ct);
        var c = await consulta;
        return Ok(new MetaSaudeDto(c.Configurado, c.Api, c.Ambientes, operacao));
    }

    private async Task<OperacaoN8nDto> OperacaoAsync(CancellationToken ct)
    {
        using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limite.CancelAfter(_limiteOperacao);
        try
        {
            return await n8n.GetOperacaoAsync(limite.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new OperacaoN8nDto(null, null, null, "O n8n não respondeu a tempo.");
        }
    }
}
