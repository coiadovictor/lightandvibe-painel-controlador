using System.Text;
using DotNetEnv;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using PainelControlador.Api.Configuration;
using PainelControlador.Api.Middlewares;
using PainelControlador.Api.Services;
using N8nOptions = PainelControlador.Api.Configuration.N8nOptions;
using Serilog;

Env.TraversePath().Load();

var builder = WebApplication.CreateBuilder(args);

// --- Serilog ---
builder.Host.UseSerilog((ctx, lc) => lc
    .ReadFrom.Configuration(ctx.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console());

// --- CORS ---
const string CorsPolicyName = "DefaultCors";
var corsOpts = new CorsOptions();
builder.Configuration.GetSection(CorsOptions.SectionName).Bind(corsOpts);
var allowedOrigins = corsOpts.GetOrigins();

builder.Services.AddCors(o => o.AddPolicy(CorsPolicyName, p =>
{
    if (allowedOrigins.Length == 0)
        p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod();
    else
        p.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod();
}));

// --- N8n Postgres ---
var n8nOpts = new N8nOptions();
builder.Configuration.GetSection(N8nOptions.SectionName).Bind(n8nOpts);
// Fallback: lê direto de env var N8n__ConnectionString
if (!n8nOpts.IsConfigured)
    n8nOpts.ConnectionString = builder.Configuration["N8n__ConnectionString"] ?? "";
builder.Services.AddSingleton(n8nOpts);
builder.Services.AddScoped<IN8nDbService, N8nDbService>();

// --- Docker (Logs Internos do Ambiente) ---
var dockerOpts = DockerOptions.FromConfiguration(builder.Configuration);
builder.Services.AddSingleton(dockerOpts);
builder.Services.AddSingleton<IDockerLogsService, DockerLogsService>();

var metaOpts = builder.Configuration.GetSection(MetaOptions.SectionName).Get<MetaOptions>() ?? new MetaOptions();
builder.Services.AddSingleton(metaOpts);
builder.Services.AddHttpClient<IMetaSaudeService, MetaSaudeService>(c =>
{
    c.BaseAddress = metaOpts.BaseAddress;
    c.Timeout = TimeSpan.FromSeconds(10);
    if (metaOpts.IsConfigured)
        c.DefaultRequestHeaders.Authorization = new("Bearer", metaOpts.Token.Trim());
});
builder.Services.AddHttpClient<IMetaPerfilService, MetaPerfilService>(c =>
{
    c.BaseAddress = metaOpts.BaseAddress;
    c.Timeout = TimeSpan.FromSeconds(30);
    if (metaOpts.IsConfigured)
        c.DefaultRequestHeaders.Authorization = new("Bearer", metaOpts.Token.Trim());
});

// --- Supabase REST ---
var sbOpts = builder.Configuration.GetSection(SupabaseOptions.SectionName).Get<SupabaseOptions>()
    ?? new SupabaseOptions();

builder.Services.AddHttpClient<SupabaseRestClient>(client =>
{
    client.BaseAddress = new Uri(sbOpts.Url.TrimEnd('/') + "/rest/v1/");
    client.DefaultRequestHeaders.Add("apikey", sbOpts.Key);
    client.DefaultRequestHeaders.Add("Authorization", $"Bearer {sbOpts.Key}");
    client.Timeout = TimeSpan.FromSeconds(30);
});

// --- Console SQL: um cliente por ambiente ---
var hmlOpts = builder.Configuration.GetSection("HMLG_Supabase").Get<SupabaseOptions>() ?? new SupabaseOptions();
void ClienteSupabase(string nome, SupabaseOptions o) => builder.Services.AddHttpClient(nome, client =>
{
    var url = string.IsNullOrWhiteSpace(o.Url) ? "https://supabase-nao-configurado.invalid" : o.Url.TrimEnd('/');
    client.BaseAddress = new Uri(url + "/rest/v1/");
    client.DefaultRequestHeaders.Add("apikey", o.Key);
    client.DefaultRequestHeaders.Add("Authorization", $"Bearer {o.Key}");
    client.Timeout = TimeSpan.FromSeconds(20);
});
ClienteSupabase("supabase-producao", sbOpts);
ClienteSupabase("supabase-homolog", hmlOpts);
builder.Services.AddScoped<ISqlService, SqlService>();
builder.Services.AddScoped<ISayuriService, SayuriService>();

var trocaOpts = builder.Configuration.GetSection(TrocaNumeroOptions.SectionName).Get<TrocaNumeroOptions>() ?? new TrocaNumeroOptions();
builder.Services.AddSingleton(trocaOpts);
builder.Services.AddHttpClient<ITrocaNumeroService, TrocaNumeroService>(c => c.Timeout = TimeSpan.FromSeconds(10));

// --- JWT ---
var jwtOpts = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
    ?? new JwtOptions();
builder.Services.AddSingleton(jwtOpts);

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtOpts.Issuer,
            ValidAudience = jwtOpts.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOpts.Secret)),
        };
    });

builder.Services.AddAuthorization();

// --- Health checks ---
builder.Services.AddHealthChecks();

// --- Services ---
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<IEmployeeService, EmployeeService>();
builder.Services.AddScoped<IHollerithService, HollerithService>();
builder.Services.AddScoped<IFichaRegistroService, FichaRegistroService>();
builder.Services.AddScoped<IIntegracoesService, IntegracoesService>();

// --- API ---
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.AddSecurityDefinition("Bearer", new Microsoft.OpenApi.Models.OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = Microsoft.OpenApi.Models.SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = Microsoft.OpenApi.Models.ParameterLocation.Header,
    });
    c.AddSecurityRequirement(new Microsoft.OpenApi.Models.OpenApiSecurityRequirement
    {
        {
            new Microsoft.OpenApi.Models.OpenApiSecurityScheme
            {
                Reference = new Microsoft.OpenApi.Models.OpenApiReference
                    { Type = Microsoft.OpenApi.Models.ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Log N8n config status at startup so it appears in EasyPanel logs
var startupLogger = app.Services.GetRequiredService<ILogger<Program>>();
startupLogger.LogInformation("N8n IsConfigured={IsConfigured} | CS={ConnectionString}",
    n8nOpts.IsConfigured,
    string.IsNullOrWhiteSpace(n8nOpts.ConnectionString) ? "(empty)" : n8nOpts.ConnectionString[..Math.Min(40, n8nOpts.ConnectionString.Length)] + "…");

app.UseMiddleware<ExceptionMiddleware>();
app.UseSerilogRequestLogging();

if (app.Environment.IsDevelopment() || app.Environment.IsStaging())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors(CorsPolicyName);
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/api/health/ready");

app.Run();

public partial class Program { }
