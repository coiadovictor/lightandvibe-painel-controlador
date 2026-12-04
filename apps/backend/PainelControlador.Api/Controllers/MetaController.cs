using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;

namespace PainelControlador.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/meta")]
public class MetaController(IMetaSaudeService meta, IN8nDbService n8n) : ControllerBase
{
    [HttpGet("saude")]
    public async Task<IActionResult> Saude(CancellationToken ct)
    {
        var consulta = meta.ConsultarAsync(ct);
        var operacao = n8n.GetOperacaoAsync(ct);
        await Task.WhenAll(consulta, operacao);
        return Ok(new MetaSaudeDto(consulta.Result.Configurado, consulta.Result.Api, consulta.Result.Ambientes, operacao.Result));
    }
}
