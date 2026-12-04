using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Services;

namespace PainelControlador.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/sayuri")]
public class SayuriController(ISayuriService sayuri) : ControllerBase
{
    private static readonly string[] Ambientes = ["producao", "homolog"];

    [HttpGet("conversas")]
    public async Task<IActionResult> Conversas([FromQuery] string? ambiente, [FromQuery] DateTimeOffset? de, [FromQuery] DateTimeOffset? ate, CancellationToken ct)
    {
        if (Erro(ambiente, de, ate) is { } erro) return erro;
        return Ok(await sayuri.ConversasAsync(ambiente!, de!.Value, ate!.Value, ct));
    }

    [HttpGet("mensagens")]
    public async Task<IActionResult> Mensagens([FromQuery] string? ambiente, [FromQuery] string? celular, [FromQuery] DateTimeOffset? de, [FromQuery] DateTimeOffset? ate, CancellationToken ct)
    {
        if (Erro(ambiente, de, ate) is { } erro) return erro;
        if (string.IsNullOrWhiteSpace(celular)) return BadRequest(new { message = "Informe o celular." });
        return Ok(await sayuri.MensagensAsync(ambiente!, celular.Trim(), de!.Value, ate!.Value, ct));
    }

    [HttpGet("eventos-conta")]
    public async Task<IActionResult> EventosConta([FromQuery] string? ambiente, [FromQuery] int limite = 20, CancellationToken ct = default)
    {
        if (!Ambientes.Contains(ambiente)) return BadRequest(new { message = "Ambiente deve ser producao ou homolog." });
        return Ok(await sayuri.EventosContaAsync(ambiente!, Limite(limite), ct));
    }

    [HttpGet("relatorio")]
    public async Task<IActionResult> Relatorio([FromQuery] string? ambiente, [FromQuery] DateTimeOffset? de, [FromQuery] DateTimeOffset? ate, [FromQuery] string? setor, CancellationToken ct)
    {
        if (Erro(ambiente, de, ate, 366) is { } erro) return erro;
        return Ok(await sayuri.RelatorioAsync(ambiente!, de!.Value, ate!.Value, string.IsNullOrWhiteSpace(setor) ? null : setor.Trim(), ct));
    }

    [HttpGet("acessos")]
    public async Task<IActionResult> Acessos([FromQuery] string? ambiente, CancellationToken ct)
    {
        if (!Ambientes.Contains(ambiente)) return BadRequest(new { message = "Ambiente deve ser producao ou homolog." });
        return Ok(await sayuri.AcessosAsync(ambiente!, ct));
    }

    public static int Limite(int pedido) => pedido <= 0 ? 20 : Math.Min(pedido, 100);

    private BadRequestObjectResult? Erro(string? ambiente, DateTimeOffset? de, DateTimeOffset? ate, int maximoDias = 92)
    {
        if (!Ambientes.Contains(ambiente)) return BadRequest(new { message = "Ambiente deve ser producao ou homolog." });
        if (de is null || ate is null) return BadRequest(new { message = "Informe o período (de e ate)." });
        if (de >= ate) return BadRequest(new { message = "O início do período deve ser anterior ao fim." });
        if (ate - de > TimeSpan.FromDays(maximoDias)) return BadRequest(new { message = $"O período máximo é de {maximoDias} dias." });
        return null;
    }
}
