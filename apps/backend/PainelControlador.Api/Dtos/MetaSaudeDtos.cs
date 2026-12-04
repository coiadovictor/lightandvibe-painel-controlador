namespace PainelControlador.Api.Dtos;

public record MetaApiDto(bool Respondeu, long? DuracaoMs, string? Mensagem);

public record MetaProblemaDto(string Entidade, int Codigo, string Mensagem, string? OQueFazer);

public record MetaNumeroDto(string? Telefone, string? NomeExibicao, string? SituacaoNome, string? Conexao, string? Qualidade, string? Limite);

public record MetaContaDto(string? Nome, string? VerificacaoEmpresa, string? RevisaoConta);

public record MetaWebhookDto(string? App, string? Numero);

public record MetaAmbienteDto(
    string Ambiente,
    string PodeEnviar,
    MetaNumeroDto? Numero,
    MetaContaDto? Conta,
    IReadOnlyList<MetaProblemaDto> Problemas,
    bool? AppInscrito,
    MetaWebhookDto? Webhook,
    string? ErroConsulta);

public record MetaConsulta(bool Configurado, MetaApiDto Api, IReadOnlyList<MetaAmbienteDto> Ambientes);

public record OperacaoN8nDto(bool? FluxoAtivo, DateTime? UltimaExecucao, int? ErrosUltimas24h, string? ErroConsulta);

public record MetaSaudeDto(bool Configurado, MetaApiDto Api, IReadOnlyList<MetaAmbienteDto> Ambientes, OperacaoN8nDto Operacao);
