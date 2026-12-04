using System.Net.Http.Headers;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Dtos;

namespace PainelControlador.Api.Services;

public interface IMetaPerfilService
{
    Task<MetaPerfilResultado> LerAsync(string ambiente, CancellationToken ct);
    Task<MetaPerfilResultado> AlterarAsync(string ambiente, string usuario, MetaPerfilAlteracao alteracao, CancellationToken ct);
    Task<MetaPerfilResultado> TrocarFotoAsync(string ambiente, string usuario, string nomeArquivo, byte[] conteudo, CancellationToken ct);
    Task<JsonElement?> HistoricoAsync(string ambiente, int limite, CancellationToken ct);
}

public class MetaPerfilService(HttpClient http, MetaOptions opts, SupabaseRestClient supabase, ILogger<MetaPerfilService> logger) : IMetaPerfilService
{
    public const int TamanhoMaximoDaFoto = 5 * 1024 * 1024;

    public static readonly string[] Categorias =
    [
        "ALCOHOL", "APPAREL", "AUTO", "BEAUTY", "EDU", "ENTERTAIN", "EVENT_PLAN", "FINANCE", "GOVT", "GROCERY", "HEALTH", "HOTEL",
        "NONPROFIT", "ONLINE_GAMBLING", "OTC_DRUGS", "OTHER", "PHYSICAL_GAMBLING", "PROF_SERVICES", "RESTAURANT", "RETAIL", "TRAVEL",
    ];

    private const string CamposDoPerfil = "about,address,description,email,profile_picture_url,websites,vertical";
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF];
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    private sealed record Resposta(JsonElement? Corpo, string? Erro);
    private sealed record Mudanca(string Campo, string NaMeta, object Valor, string? Anterior, string? Novo);

    public async Task<MetaPerfilResultado> LerAsync(string ambiente, CancellationToken ct)
    {
        if (Numero(ambiente) is not { } id) return Falha("Integração com a Meta não configurada para este ambiente.");
        var perfilT = EnviarAsync(new HttpRequestMessage(HttpMethod.Get, $"{id}/whatsapp_business_profile?fields={CamposDoPerfil}"), ct);
        var numeroT = EnviarAsync(new HttpRequestMessage(HttpMethod.Get, $"{id}?fields=display_phone_number,verified_name,name_status"), ct);
        var perfil = await perfilT;
        var numero = await numeroT;
        if (perfil.Erro is not null) return Falha(perfil.Erro);

        JsonElement? p = perfil.Corpo is { } c && c.TryGetProperty("data", out var dados) && dados.ValueKind == JsonValueKind.Array && dados.GetArrayLength() > 0 ? dados[0] : null;
        var sites = p is { } pp && pp.TryGetProperty("websites", out var w) && w.ValueKind == JsonValueKind.Array
            ? w.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x != "").ToArray()
            : [];
        return new MetaPerfilResultado(true, numero.Erro, new MetaPerfilDto(
            Texto(p, "about"), Texto(p, "description"), Texto(p, "address"), Texto(p, "email"), sites, Texto(p, "vertical"), Texto(p, "profile_picture_url"),
            Texto(numero.Corpo, "display_phone_number"), Texto(numero.Corpo, "verified_name"), Texto(numero.Corpo, "name_status")));
    }

    public async Task<MetaPerfilResultado> AlterarAsync(string ambiente, string usuario, MetaPerfilAlteracao alteracao, CancellationToken ct)
    {
        if (Numero(ambiente) is not { } id) return Falha("Integração com a Meta não configurada para este ambiente.");
        var a = alteracao with
        {
            Recado = alteracao.Recado?.Trim(),
            Descricao = alteracao.Descricao?.Trim(),
            Endereco = alteracao.Endereco?.Trim(),
            Email = alteracao.Email?.Trim(),
            Sites = alteracao.Sites?.Select(s => (s ?? "").Trim()).Where(s => s != "").ToArray(),
            Categoria = alteracao.Categoria?.Trim(),
        };
        if (Invalido(a) is { } motivo) return Falha(motivo);

        var lido = await LerAsync(ambiente, ct);
        if (lido.Perfil is not { } atual) return Falha(lido.Mensagem ?? "Não foi possível ler o perfil atual na Meta.");

        var mudancas = new List<Mudanca>();
        void Compara(string campo, string naMeta, string? novo, string? anterior)
        {
            if (novo is not null && novo != (anterior ?? "").Trim()) mudancas.Add(new Mudanca(campo, naMeta, novo, anterior, novo));
        }
        Compara("recado", "about", a.Recado, atual.Recado);
        Compara("descricao", "description", a.Descricao, atual.Descricao);
        Compara("endereco", "address", a.Endereco, atual.Endereco);
        Compara("email", "email", a.Email, atual.Email);
        if (a.Sites is not null && !a.Sites.SequenceEqual(atual.Sites))
            mudancas.Add(new Mudanca("sites", "websites", a.Sites, string.Join(' ', atual.Sites), string.Join(' ', a.Sites)));
        Compara("categoria", "vertical", a.Categoria, atual.Categoria);
        if (mudancas.Count == 0) return new MetaPerfilResultado(true, "Nada mudou.", atual);

        var corpo = new Dictionary<string, object> { ["messaging_product"] = "whatsapp" };
        foreach (var m in mudancas) corpo[m.NaMeta] = m.Valor;
        var envio = await EnviarAsync(Post($"{id}/whatsapp_business_profile", corpo), CancellationToken.None);
        if (envio.Erro is not null) return Falha(envio.Erro);

        return await ConcluirAsync(ambiente, usuario, mudancas);
    }

    public async Task<MetaPerfilResultado> TrocarFotoAsync(string ambiente, string usuario, string nomeArquivo, byte[] conteudo, CancellationToken ct)
    {
        if (Numero(ambiente) is not { } id) return Falha("Integração com a Meta não configurada para este ambiente.");
        var tipo = conteudo.AsSpan().StartsWith(Jpeg) ? "image/jpeg" : conteudo.AsSpan().StartsWith(Png) ? "image/png" : null;
        if (tipo is null) return Falha("O arquivo precisa ser uma imagem JPEG ou PNG.");
        if (conteudo.Length > TamanhoMaximoDaFoto) return Falha("A imagem precisa ter no máximo 5 MB.");
        if (string.IsNullOrWhiteSpace(opts.AppId)) return Falha("Falta configurar o AppId da Meta no painel (Meta__AppId) para trocar a foto.");

        var nome = Path.GetFileName((nomeArquivo ?? "").Replace('\\', '/'));
        if (nome == "") nome = tipo == "image/png" ? "foto.png" : "foto.jpg";
        var sessao = await EnviarAsync(new HttpRequestMessage(HttpMethod.Post,
            $"{opts.AppId.Trim()}/uploads?file_name={Uri.EscapeDataString(nome)}&file_length={conteudo.Length}&file_type={Uri.EscapeDataString(tipo)}"), ct);
        if (sessao.Erro is not null) return Falha(sessao.Erro);
        if (Texto(sessao.Corpo, "id") is not { } idSessao || !idSessao.StartsWith("upload:")) return Falha("A Meta não abriu o envio da imagem.");

        var envio = new HttpRequestMessage(HttpMethod.Post, new Uri(http.BaseAddress!.AbsoluteUri + idSessao)) { Content = new ByteArrayContent(conteudo) };
        envio.Headers.Authorization = new AuthenticationHeaderValue("OAuth", opts.Token.Trim());
        envio.Headers.Add("file_offset", "0");
        var enviado = await EnviarAsync(envio, ct);
        if (enviado.Erro is not null) return Falha(enviado.Erro);
        if (Texto(enviado.Corpo, "h") is not { } handle) return Falha("A Meta não confirmou o envio da imagem.");

        var aplicado = await EnviarAsync(Post($"{id}/whatsapp_business_profile", new Dictionary<string, object> { ["messaging_product"] = "whatsapp", ["profile_picture_handle"] = handle }), CancellationToken.None);
        if (aplicado.Erro is not null) return Falha(aplicado.Erro);

        var descricao = $"{nome} ({conteudo.Length} bytes, sha256 {Convert.ToHexString(SHA256.HashData(conteudo)).ToLowerInvariant()})";
        return await ConcluirAsync(ambiente, usuario, [new Mudanca("foto", "profile_picture_handle", handle, null, descricao)]);
    }

    public async Task<JsonElement?> HistoricoAsync(string ambiente, int limite, CancellationToken ct)
    {
        try
        {
            using var doc = JsonDocument.Parse(await supabase.RpcAsync("painel_perfil_historico", new { p_ambiente = ambiente, p_limite = limite }, ct));
            return doc.RootElement.Clone();
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Falha ao ler painel_perfil_historico: {Tipo}", ex.GetType().Name);
            return null;
        }
    }

    private async Task<MetaPerfilResultado> ConcluirAsync(string ambiente, string usuario, List<Mudanca> mudancas)
    {
        var gravado = false;
        var motivo = "nenhuma linha gravada";
        try
        {
            var linhas = await supabase.RpcAsync("painel_perfil_registrar", new
            {
                p_usuario = usuario,
                p_ambiente = ambiente,
                p_alteracoes = mudancas.Select(m => new { campo = m.Campo, anterior = m.Anterior, novo = m.Novo }),
            }, CancellationToken.None);
            gravado = int.TryParse(linhas, out var n) && n > 0;
        }
        catch (Exception ex)
        {
            motivo = ex.GetType().Name;
        }

        if (!gravado)
            logger.LogWarning("Perfil de {Ambiente} alterado por {Usuario} ({Campos}) sem registro: painel_perfil_registrar falhou ({Motivo})",
                ambiente, usuario, string.Join(", ", mudancas.Select(m => m.Campo)), motivo);

        var relido = await LerAsync(ambiente, CancellationToken.None);
        return new MetaPerfilResultado(true, gravado ? null : "A alteração foi feita na Meta, mas não ficou registrada no histórico.", relido.Perfil, gravado);
    }

    private static string? Invalido(MetaPerfilAlteracao a)
    {
        if (a.Recado is { } recado && (recado.Length < 1 || recado.Length > 139)) return "O recado precisa ter de 1 a 139 caracteres.";
        if (a.Descricao is { Length: > 512 }) return "A descrição pode ter até 512 caracteres.";
        if (a.Endereco is { Length: > 256 }) return "O endereço pode ter até 256 caracteres.";
        if (a.Email is { Length: > 0 } email && (email.Length > 128 || !MailAddress.TryCreate(email, out var endereco) || endereco.Address != email))
            return "Informe um e-mail válido, com até 128 caracteres.";
        if (a.Sites is { } sites)
        {
            if (sites.Length > 2) return "O perfil aceita no máximo dois sites.";
            if (sites.Any(s => s.Length > 256 || !Uri.TryCreate(s, UriKind.Absolute, out var u) || (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps)))
                return "Cada site precisa começar com http:// ou https:// e ter até 256 caracteres.";
        }
        if (a.Categoria is { Length: > 0 } categoria && !Categorias.Contains(categoria)) return "Categoria fora da lista aceita pela Meta.";
        return null;
    }

    private string? Numero(string ambiente)
    {
        var a = ambiente == "homolog" ? opts.Homolog : opts.Producao;
        return opts.IsConfigured && a.IsConfigured ? a.PhoneNumberId.Trim() : null;
    }

    private static HttpRequestMessage Post(string caminho, object corpo) =>
        new(HttpMethod.Post, caminho) { Content = new StringContent(JsonSerializer.Serialize(corpo), Encoding.UTF8, "application/json") };

    private async Task<Resposta> EnviarAsync(HttpRequestMessage pedido, CancellationToken ct)
    {
        try
        {
            using (pedido)
            using (var resposta = await http.SendAsync(pedido, ct))
            {
                JsonElement? corpo = null;
                try
                {
                    using var doc = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync(ct));
                    if (doc.RootElement.ValueKind == JsonValueKind.Object) corpo = doc.RootElement.Clone();
                }
                catch (JsonException)
                {
                }

                JsonElement? erro = corpo is { } c && c.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.Object ? e : null;
                if (resposta.IsSuccessStatusCode && corpo is not null && erro is null) return new Resposta(corpo, null);
                var mensagem = erro is null ? $"A Meta respondeu {(int)resposta.StatusCode} sem detalhes." : MetaSaudeService.ErroDaGraph(erro.Value);
                return new Resposta(null, SemToken(mensagem));
            }
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return new Resposta(null, "A Meta não respondeu a tempo.");
        }
        catch (HttpRequestException)
        {
            return new Resposta(null, "Não foi possível conectar à Meta.");
        }
    }

    private string SemToken(string texto) => string.IsNullOrWhiteSpace(opts.Token) ? texto : texto.Replace(opts.Token.Trim(), "***");

    private static string? Texto(JsonElement? pai, string nome) =>
        pai is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static MetaPerfilResultado Falha(string mensagem) => new(false, mensagem, null);
}
