namespace PainelControlador.Api.Dtos;

public record MetaPerfilDto(
    string? Recado,
    string? Descricao,
    string? Endereco,
    string? Email,
    string[] Sites,
    string? Categoria,
    string? FotoUrl,
    string? Numero,
    string? NomeExibicao,
    string? SituacaoNome);

public record MetaPerfilAlteracao(string? Recado, string? Descricao, string? Endereco, string? Email, string[]? Sites, string? Categoria);

public record MetaPerfilResultado(bool Ok, string? Mensagem, MetaPerfilDto? Perfil, bool HistoricoGravado = true);
