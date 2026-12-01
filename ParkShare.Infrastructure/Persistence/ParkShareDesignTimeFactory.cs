using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace ParkShare.Infrastructure.Persistence;

/// <summary>Builds the model for migration tooling without starting the API or reading application secrets.</summary>
public class ParkShareDesignTimeFactory : IDesignTimeDbContextFactory<ParkShareDbContext>
{
    /// <inheritdoc/>
    public ParkShareDbContext CreateDbContext(string[] args)
        => new(new DbContextOptionsBuilder<ParkShareDbContext>()
            .UseSqlServer("Server=(localdb)\\MSSQLLocalDB;Database=ParkShare_Design;Integrated Security=True;TrustServerCertificate=True")
            .Options);
}
