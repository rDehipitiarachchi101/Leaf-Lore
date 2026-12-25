package com.leaflore.health;

import java.time.Duration;

import com.leaflore.Relay;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

/** A connection can die without either side being told. The check must give up on it, not wait forever. */
@Testcontainers
class SilentConnectionTests {

	@Container
	static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17"));

	private final TestClock clock = new TestClock();

	@Test
	void healthRecoversByItselfAfterAConnectionDiesSilently() throws Exception {
		try (Relay relay = new Relay(postgres)) {
			DatabaseCheck check = new DatabaseCheck(through(relay), clock);
			check.run();
			assertThat(check.isUp()).isTrue();

			clock.advance(Duration.ofMinutes(1));
			relay.loseConnectionSending("SELECT 1");
			assertTimeoutPreemptively(Duration.ofSeconds(10), check::run, "the check is stuck on the dead connection");
			assertThat(relay.hasLostIt()).as("the relay swallowed the check").isTrue();
			assertThat(check.isUp()).isFalse();

			check.run();
			assertThat(check.isUp()).isTrue();
		}
	}

	private static JdbcConnectionDetails through(Relay relay) {
		return new JdbcConnectionDetails() {

			@Override
			public String getJdbcUrl() {
				return relay.jdbcUrl(postgres);
			}

			@Override
			public String getUsername() {
				return postgres.getUsername();
			}

			@Override
			public String getPassword() {
				return postgres.getPassword();
			}

		};
	}

}
