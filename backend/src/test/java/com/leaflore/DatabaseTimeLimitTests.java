package com.leaflore;

import java.io.IOException;
import java.sql.Connection;
import java.sql.ResultSet;
import java.time.Duration;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistrar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

/** How long the app waits for Postgres, with the app's real settings and a network that can drop a connection. */
@SpringBootTest
class DatabaseTimeLimitTests {

	@Autowired
	private JdbcTemplate jdbc;

	@Autowired
	private Relay relay;

	@Autowired
	private Flyway flyway;

	@Test
	void aQueryWhoseConnectionDiedSilentlyFailsInsteadOfHanging() {
		relay.loseConnectionSending("SELECT 'lost'");
		assertTimeoutPreemptively(Duration.ofSeconds(20), () -> assertThrows(DataAccessException.class,
				() -> jdbc.queryForObject("SELECT 'lost'", String.class)), "the query is stuck");
		assertThat(relay.hasLostIt()).as("the relay swallowed the query").isTrue();

		assertThat(jdbc.queryForObject("SELECT 'fine'", String.class)).isEqualTo("fine");
	}

	@Test
	void postgresStopsASlowQueryItselfSoNothingIsLeftRunning() {
		assertThrows(DataAccessException.class, () -> jdbc.execute("SELECT pg_sleep(60)"));

		assertThat(jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE query = 'SELECT pg_sleep(60)' "
				+ "AND state = 'active'", Integer.class))
			.isZero();
	}

	@Test
	void postgresDropsATransactionWhoseAppWentSilent() {
		assertThat(jdbc.queryForObject("SHOW idle_in_transaction_session_timeout", String.class)).isEqualTo("30s");
	}

	/** A migration that rewrites a big table can take minutes. */
	@Test
	void migrationsHaveNoTimeLimit() throws Exception {
		try (Connection migration = flyway.getConfiguration().getDataSource().getConnection()) {
			assertThat(migration.getNetworkTimeout()).isZero();
			try (ResultSet limit = migration.createStatement().executeQuery("SHOW statement_timeout")) {
				limit.next();
				assertThat(limit.getString(1)).isEqualTo("0");
			}
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class DatabaseBehindARelay {

		// Not @ServiceConnection, which would connect the app straight to the container
		@Bean
		PostgreSQLContainer postgres() {
			return new PostgreSQLContainer(DockerImageName.parse("postgres:17"));
		}

		@Bean
		Relay relay(PostgreSQLContainer postgres) throws IOException {
			postgres.start();
			return new Relay(postgres);
		}

		@Bean
		DynamicPropertyRegistrar addressOfTheRelay(PostgreSQLContainer postgres, Relay relay) {
			return registry -> {
				registry.add("DB_URL", () -> relay.jdbcUrl(postgres));
				registry.add("DB_USER", postgres::getUsername);
				registry.add("DB_PASSWORD", postgres::getPassword);
			};
		}

	}

}
