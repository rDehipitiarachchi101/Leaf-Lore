package com.leaflore;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Runs the app the way production does: as the normal role made by deploy/init-db.sql.
 * The context starting at all proves that role can run every migration.
 */
@SpringBootTest
class DatabaseRoleTests {

	private static final String APP_PASSWORD = "app-password";

	@Autowired
	private JdbcTemplate jdbc;

	@Test
	void migrationsRunAsANormalRole() {
		Map<String, Object> role = jdbc
			.queryForMap("SELECT rolname, rolsuper FROM pg_roles WHERE rolname = current_user");

		assertThat(role).containsEntry("rolname", "leaflore").containsEntry("rolsuper", false);
	}

	@Test
	void theAppCannotRunShellCommands() {
		assertThatThrownBy(() -> jdbc.execute("COPY (SELECT 1) TO PROGRAM 'cat > /dev/null'"))
			.rootCause()
			.hasMessageContaining("permission denied");
	}

	// Not TestcontainersConfiguration or @ServiceConnection: both would log the app in as the superuser
	@TestConfiguration(proxyBeanMethods = false)
	static class ProductionDatabase {

		@Bean
		PostgreSQLContainer productionPostgres() {
			return new PostgreSQLContainer(DockerImageName.parse("postgres:17")).withDatabaseName("leaflore")
				.withUsername("postgres")
				.withPassword("admin-password")
				.withEnv("DB_PASSWORD", APP_PASSWORD)
				.withCopyFileToContainer(MountableFile.forHostPath("../deploy/init-db.sql"),
						"/docker-entrypoint-initdb.d/init-db.sql");
		}

		@Bean
		DynamicPropertyRegistrar appLogin(PostgreSQLContainer postgres) {
			return registry -> {
				registry.add("spring.datasource.url", postgres::getJdbcUrl);
				registry.add("spring.datasource.username", () -> "leaflore");
				registry.add("spring.datasource.password", () -> APP_PASSWORD);
			};
		}

	}

}
