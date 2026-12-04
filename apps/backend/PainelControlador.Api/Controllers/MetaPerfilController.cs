using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PainelControlador.Api.Dtos;
using PainelControlador.Api.Services;

namespace PainelControlador.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/meta/perfil")]
public class MetaPerfilController(IMetaPerfilService perfil) : ControllerBase
{
    private const long LimiteDoEnvio = 6 * 1024 * 1024;
    private static readonly string[] Ambientes = ["producao", "homolog"];

    [HttpGet]
    public async Task<IActionResult> Ler([FromQuery] string? ambiente, CancellationToken ct)
    {
        if (AmbienteInvalido(ambiente) is { } erro) return erro;
        return Ok(await perfil.LerAsync(ambiente!, ct));
    }

    [HttpPut]
    public async Task<IActionResult> Alterar([FromQuery] string? ambiente, [FromBody] MetaPerfilAlteracao? alteracao, CancellationToken ct)
    {
        if (AmbienteInvalido(ambiente) is { } erro) return erro;
        if (alteracao is null) return BadRequest(new { message = "Informe os campos a alterar." });
        if (Usuario() is not { } usuario) return Unauthorized();
        return Ok(await perfil.AlterarAsync(ambiente!, usuario, alteracao, ct));
    }

    [HttpPost("foto")]
    [RequestSizeLimit(LimiteDoEnvio)]
    public async Task<IActionResult> Foto([FromQuery] string? ambiente, IFormFile? arquivo, CancellationToken ct)
    {
        if (AmbienteInvalido(ambiente) is { } erro) return erro;
        if (arquivo is null || arquivo.Length == 0) return BadRequest(new { message = "Escolha a imagem." });
        if (arquivo.Length > LimiteDoEnvio) return BadRequest(new { message = "A imagem precisa ter no máximo 5 MB." });
        if (Usuario() is not { } usuario) return Unauthorized();
        using var memoria = new MemoryStream();
        await arquivo.CopyToAsync(memoria, ct);
        return Ok(await perfil.TrocarFotoAsync(ambiente!, usuario, arquivo.FileName, memoria.ToArray(), ct));
    }

    [HttpGet("historico")]
    public async Task<IActionResult> Historico([FromQuery] string? ambiente, [FromQuery] int limite = 50, CancellationToken ct = default)
    {
        if (AmbienteInvalido(ambiente) is { } erro) return erro;
        var itens = await perfil.HistoricoAsync(ambiente!, limite <= 0 ? 50 : Math.Min(limite, 200), ct);
        return Ok(new { disponivel = itens is not null, itens });
    }

    private BadRequestObjectResult? AmbienteInvalido(string? ambiente) =>
        Ambientes.Contains(ambiente) ? null : BadRequest(new { message = "Ambiente deve ser producao ou homolog." });

    private string? Usuario() => User.FindFirstValue(ClaimTypes.Name) is { Length: > 0 } nome ? nome : null;
}
