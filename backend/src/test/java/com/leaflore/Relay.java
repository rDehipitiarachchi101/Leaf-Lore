package com.leaflore;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;

import org.testcontainers.containers.JdbcDatabaseContainer;

/**
 * Passes bytes between the app and Postgres. Told to, it swallows one connection: both sides stay connected and hear
 * nothing more, as when a network drops it silently. New connections work as before.
 */
public class Relay implements Closeable {

	private final AtomicReference<String> toLose = new AtomicReference<>();

	private final ServerSocket server = new ServerSocket(0, 50, InetAddress.getByName("localhost"));

	private final List<Socket> sockets = new CopyOnWriteArrayList<>();

	private final String host;

	private final int target;

	public Relay(JdbcDatabaseContainer<?> database) throws IOException {
		this.host = database.getHost();
		this.target = database.getFirstMappedPort();
		Thread.startVirtualThread(this::accept);
	}

	/** The database's address through this relay. */
	public String jdbcUrl(JdbcDatabaseContainer<?> database) {
		return "jdbc:postgresql://localhost:" + server.getLocalPort() + "/" + database.getDatabaseName();
	}

	/** Swallows the next connection that sends this text. */
	public void loseConnectionSending(String text) {
		toLose.set(text);
	}

	public boolean hasLostIt() {
		return toLose.get() == null;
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
				String text = toLose.get();
				if (text != null && new String(buffer, 0, n, StandardCharsets.ISO_8859_1).contains(text)
						&& toLose.compareAndSet(text, null)) {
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
