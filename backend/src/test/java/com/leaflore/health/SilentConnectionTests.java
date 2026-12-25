package com.leaflore.health;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;

import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import org.springframework.jdbc.core.JdbcTemplate;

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
		try (Relay relay = new Relay(postgres.getHost(), postgres.getMappedPort(5432));
				HikariDataSource pool = new HikariDataSource()) {
			pool.setJdbcUrl("jdbc:postgresql://localhost:" + relay.port() + "/" + postgres.getDatabaseName());
			pool.setUsername(postgres.getUsername());
			pool.setPassword(postgres.getPassword());
			DatabaseCheck check = new DatabaseCheck(new JdbcTemplate(pool), clock);
			check.run();
			assertThat(check.isUp()).isTrue();

			clock.advance(Duration.ofMinutes(1));
			relay.loseTheNextCheck.set(true);
			assertTimeoutPreemptively(Duration.ofSeconds(10), check::run, "the check is stuck on the dead connection");
			assertThat(relay.loseTheNextCheck).as("the relay swallowed the check").isFalse();
			assertThat(check.isUp()).isFalse();

			check.run();
			assertThat(check.isUp()).isTrue();
		}
	}

	/**
	 * Passes bytes between the app and Postgres. Told to, it swallows the connection that carries the next check:
	 * both sides stay connected and hear nothing more. New connections work as before.
	 */
	private static class Relay implements Closeable {

		final AtomicBoolean loseTheNextCheck = new AtomicBoolean();

		private final ServerSocket server = new ServerSocket(0, 50, InetAddress.getByName("localhost"));

		private final List<Socket> sockets = new CopyOnWriteArrayList<>();

		private final String host;

		private final int target;

		Relay(String host, int target) throws IOException {
			this.host = host;
			this.target = target;
			Thread.startVirtualThread(this::accept);
		}

		int port() {
			return server.getLocalPort();
		}

		private void accept() {
			try {
				while (true) {
					Socket app = server.accept();
					Socket database = new Socket(host, target);
					sockets.addAll(List.of(app, database));
					Thread.startVirtualThread(() -> copy(app, database));
					Thread.startVirtualThread(() -> copy(database, app));
				}
			}
			catch (IOException e) {
				// The test is over and the relay is closed
			}
		}

		private void copy(Socket from, Socket to) {
			try {
				InputStream in = from.getInputStream();
				OutputStream out = to.getOutputStream();
				byte[] buffer = new byte[8192];
				for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) {
					boolean check = new String(buffer, 0, n, StandardCharsets.ISO_8859_1).contains("SELECT 1");
					if (check && loseTheNextCheck.compareAndSet(true, false)) {
						return;
					}
					out.write(buffer, 0, n);
					out.flush();
				}
				to.close();
			}
			catch (IOException e) {
				// One side hung up
			}
		}

		@Override
		public void close() throws IOException {
			server.close();
			for (Socket socket : sockets) {
				socket.close();
			}
		}

	}

}
