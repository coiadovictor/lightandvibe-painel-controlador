namespace PainelControlador.Api.Configuration;

public class MetaAmbienteOptions
{
    public string WabaId { get; set; } = "";
    public string PhoneNumberId { get; set; } = "";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(WabaId) && !string.IsNullOrWhiteSpace(PhoneNumberId);
}

public class MetaOptions
{
    public const string SectionName = "Meta";
    public string Token { get; set; } = "";
    public string GraphUrl { get; set; } = "https://graph.facebook.com/v27.0";
    public string AppId { get; set; } = "";
    public MetaAmbienteOptions Producao { get; set; } = new();
    public MetaAmbienteOptions Homolog { get; set; } = new();
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Token);
}
