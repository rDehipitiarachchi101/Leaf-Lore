package com.leaflore;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import com.leaflore.deploy.ComposeFile;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Runs the app against a database set up by deploy/compose.prod.yml itself, with the login that file gives the
 * backend. The context starting at all proves that login can run every migration.
 */
@SpringBootTest
class DatabaseRoleTests {

	private static final Path COMPOSE_FILE = Path.of("../deploy/compose.prod.yml");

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

		/** The values .env gives on the server. */
		@Bean
		ComposeFile compose() throws IOException {
			return new ComposeFile(COMPOSE_FILE, Map.of("DOMAIN", "localhost", "TAG", "unused", "DB_PASSWORD",
					"app-password", "DB_ADMIN_PASSWORD", "admin-password", "SIGNUP_OPEN", "false"));
		}

		/** The db service: its image, its settings and its setup files. */
		@Bean
		GenericContainer<?> productionPostgres(ComposeFile compose) {
			GenericContainer<?> postgres = new GenericContainer<>(DockerImageName.parse(compose.image("db")))
				.withEnv(compose.environment("db"))
				.withExposedPorts(5432)
				// Once for the temporary server that runs the setup files, once for the real one
				.waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*", 2));
			compose.mounts("db").forEach((inContainer, onHost) -> {
				if (inContainer.startsWith("/docker-entrypoint-initdb.d")) {
					Path file = COMPOSE_FILE.resolveSibling(onHost).normalize();
					postgres.withCopyFileToContainer(MountableFile.forHostPath(file), inContainer);
				}
			});
			return postgres;
		}

		/** The backend service's login. Only the address differs: the container's port on this machine. */
		@Bean
		DynamicPropertyRegistrar appLogin(ComposeFile compose, GenericContainer<?> productionPostgres) {
			Map<String, String> backend = compose.environment("backend");
			assertThat(backend).as("the backend's settings").containsKeys("DB_URL", "DB_PASSWORD");
			assertThat(backend.keySet()).as("settings that would override that login")
				.noneMatch(name -> name.matches("(?i)(spring[._]|java_tool_options|jdk_java_options).*"));
			String url = backend.get("DB_URL");
			String database = url.substring(url.lastIndexOf('/') + 1);
			return registry -> {
				registry.add("DB_URL", () -> "jdbc:postgresql://" + productionPostgres.getHost() + ":"
						+ productionPostgres.getMappedPort(5432) + "/" + database);
				// A login name the file leaves out comes from application.properties, as in production
				for (String name : List.of("DB_USER", "DB_PASSWORD")) {
					if (backend.containsKey(name)) {
						registry.add(name, () -> backend.get(name));
					}
				}
			};
		}

	}

}
