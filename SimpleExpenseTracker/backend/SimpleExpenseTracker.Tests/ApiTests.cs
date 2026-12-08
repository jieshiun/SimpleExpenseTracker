using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SimpleExpenseTracker.Application;
using SimpleExpenseTracker.Domain;
using Xunit;

namespace SimpleExpenseTracker.Tests;
public sealed class ApiFactory(string? databasePath = null, bool preserveFiles = false, bool recurringEnabled = false) : WebApplicationFactory<Program>
{
    private readonly string file = databasePath ?? Path.Combine(Path.GetTempPath(), $"expense-{Guid.NewGuid()}.db");
    protected override void ConfigureWebHost(IWebHostBuilder builder) => builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:Default"] = $"Data Source={file};Pooling=False", ["Recurring:Enabled"] = recurringEnabled.ToString() }));
    protected override void Dispose(bool disposing) { base.Dispose(disposing); if (!preserveFiles) { if (File.Exists(file)) File.Delete(file); if (Directory.Exists(file + ".backups")) Directory.Delete(file + ".backups", true); } }
}
public abstract class ApiTestBase : IDisposable
{
    private readonly ApiFactory factory = new();
    protected readonly HttpClient Client;
    protected static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    protected ApiTestBase()
    {
        Client = factory.CreateClient();
        using var response = Client.GetAsync("/api/backups").GetAwaiter().GetResult();
        response.EnsureSuccessStatusCode();
        Client.DefaultRequestHeaders.Add("X-Ledger-Generation", response.Headers.GetValues("X-Ledger-Generation").Single());
    }
    public void Dispose() { Client.Dispose(); factory.Dispose(); GC.SuppressFinalize(this); }
    protected async Task<TransactionInput> Input(TransactionType type = TransactionType.Expense, decimal amount = 350, string date = "2026-10-03")
    {
        var categories = await Client.GetFromJsonAsync<CategoryDto[]>("/api/categories", Json);
        var accounts = await Client.GetFromJsonAsync<AccountDto[]>("/api/accounts", Json);
        var members = await Client.GetFromJsonAsync<MemberDto[]>("/api/members", Json);
        return new() { Ownership = OwnershipKind.Personal, OwnerMemberId = members!.First().Id, OperatorId = members!.First().Id, ClientRequestId = Guid.NewGuid(), Type = type, Amount = amount, CategoryId = categories!.First(c => c.Type == type).Id, AccountId = accounts!.First().Id, TransactionDate = DateTime.Parse(date), Note = "午餐" };
    }
    protected async Task<HttpResponseMessage> DeleteTransaction(int id, int? version = null, int? actor = null)
    {
        var item = await Client.GetFromJsonAsync<TransactionDto>($"/api/transactions/{id}", Json);
        var members = await Client.GetFromJsonAsync<MemberDto[]>("/api/members", Json);
        return await Client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/transactions/{id}") { Content = JsonContent.Create(new TransactionAction { OperatorId = actor ?? members!.First().Id, Version = version ?? item!.Version }, options: Json) });
    }
    protected async Task<TransactionDto> Create(TransactionInput input)
    {
        var response = await Client.PostAsJsonAsync("/api/transactions", input with { ClientRequestId = Guid.NewGuid() }, Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TransactionDto>(Json))!;
    }
}

public class ApiTests : ApiTestBase
{
    [Fact]
    public async Task CategoryDetailsSortNumericallyAcrossPagesAndKeepFilters()
    {
        var input = (await Input()) with { Ownership = OwnershipKind.Shared, OwnerMemberId = null };
        decimal[] amounts = [9, 1000, 99.99m, 999999999999.98m, 999999999999.99m, .01m];
        foreach (var amount in amounts) await Create(input with { Amount = amount });
        await Create(input with { Amount = 9999, TransactionDate = new DateTime(2026, 9, 3) });
        await Create(await Input(amount: 8888)); // personal: excluded by the shared filter
        await Create(await Input(TransactionType.Income, 7777));
        var removed = await Create(input with { Amount = 6666 }); await DeleteTransaction(removed.Id);
        var found = new List<decimal>();
        for (var page = 1; page <= 3; page++)
        {
            var result = (await Client.GetFromJsonAsync<PageDto<TransactionDto>>($"/api/transactions?year=2026&month=10&type=Expense&categoryId={input.CategoryId}&ownership=Shared&sort=AmountDescending&pageSize=2&page={page}", Json))!;
            Assert.Equal(amounts.Length, result.Total); found.AddRange(result.Items.Select(t => t.Amount));
        }
        Assert.Equal(amounts.OrderDescending(), found);
        Assert.Equal(HttpStatusCode.BadRequest, (await Client.GetAsync("/api/transactions?sort=99")).StatusCode);
    }
    [Theory]
    [InlineData(TransactionType.Expense)]
    [InlineData(TransactionType.Income)]
    public async Task CreateUpdateDelete(TransactionType type)
    {
        var input = await Input(type);
        var item = await Create(input);
        var updated = await Client.PutAsJsonAsync($"/api/transactions/{item.Id}", input with { Amount = 420.50m, Version = item.Version }, Json);
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal(420.50m, (await updated.Content.ReadFromJsonAsync<TransactionDto>(Json))!.Amount);
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteTransaction(item.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Client.GetAsync($"/api/transactions/{item.Id}")).StatusCode);
    }
    [Fact]
    public async Task RejectInvalidValues()
    {
        var input = await Input();
        foreach (var invalid in new[] { input with { Amount = 0 }, input with { Amount = -1 }, input with { Amount = .001m }, input with { Type = TransactionType.Income }, input with { CategoryId = 999999 }, input with { AccountId = 999999 }, input with { TransactionDate = null } })
            Assert.Equal(HttpStatusCode.BadRequest, (await Client.PostAsJsonAsync("/api/transactions", invalid, Json)).StatusCode);
    }
    [Fact]
    public async Task UsedReferencesAreDisabledAndHistoryRemainsEditable()
    {
        var input = await Input(); var item = await Create(input);
        await Client.DeleteAsync($"/api/categories/{input.CategoryId}");
        await Client.DeleteAsync($"/api/accounts/{input.AccountId}");
        Assert.False((await Client.GetFromJsonAsync<CategoryDto>($"/api/categories/{input.CategoryId}", Json))!.IsActive);
        Assert.False((await Client.GetFromJsonAsync<AccountDto>($"/api/accounts/{input.AccountId}", Json))!.IsActive);
        Assert.Equal(HttpStatusCode.BadRequest, (await Client.PostAsJsonAsync("/api/transactions", input, Json)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Client.PutAsJsonAsync($"/api/transactions/{item.Id}", input with { Note = "修改備註", Version = item.Version }, Json)).StatusCode);
    }
    [Fact]
    public async Task FiltersAndPaginationAreValidated()
    {
        await Create(await Input());
        var result = await Client.GetFromJsonAsync<PageDto<TransactionDto>>("/api/transactions?year=2026&month=10&pageSize=1", Json);
        Assert.Equal(1, result!.Total);
        Assert.Single(result.Items);
        Assert.Equal(HttpStatusCode.BadRequest, (await Client.GetAsync("/api/transactions?month=13&page=0")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Client.GetAsync("/api/transactions?month=10")).StatusCode);
    }
}
