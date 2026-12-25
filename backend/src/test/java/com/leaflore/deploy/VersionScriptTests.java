package com.leaflore.deploy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;

/** deploy/version.sh: after any mix of deploys, failures and rollbacks, the log's last line names the way back. */
class VersionScriptTests {

	private static final String A = "aaaaaaaaaaaa";

	private static final String B = "bbbbbbbbbbbb";

	private static final String C = "cccccccccccc";

	@TempDir
	Path server;

	@BeforeEach
	void aFreshServer() throws IOException {
		Files.copy(Path.of("../deploy/version.sh"), server.resolve("version.sh"));
		Files.writeString(server.resolve(".env"), "DOMAIN=example.com\nTAG=\nDB_PASSWORD=a/b&c\n");
	}

	@Test
	void afterGoodDeploysTheWayBackIsTheOneBefore() throws Exception {
		run("use", A);
		assertThat(wayBack()).isEqualTo("nothing yet");
		run("works");
		run("use", B);
		assertThat(wayBack()).isEqualTo(A);
		run("works");
		run("use", C);
		assertThat(wayBack()).isEqualTo(B);
	}

	@Test
	void afterARollbackTheWayBackIsNotTheVersionThatIsRunning() throws Exception {
		deployed(A);
		deployed(B);
		deployed(C);
		run("failed");
		assertThat(wayBack()).isEqualTo(B);

		run("use", B);
		assertThat(wayBack()).isEqualTo(A);
		run("failed");
		assertThat(wayBack()).isEqualTo(A);
	}

	@Test
	void afterTwoFailedDeploysTheWayBackIsTheLastOneThatWorked() throws Exception {
		deployed(A);
		run("use", B);
		run("failed");
		run("use", C);
		assertThat(wayBack()).isEqualTo(A);
		run("failed");
		assertThat(wayBack()).isEqualTo(A);
	}

	@Test
	void theNextVersionWaitsUntilTheCurrentOneIsRecorded() throws Exception {
		run("use", A);
		assertThat(exitCode("use", B)).isEqualTo(1);
		assertThat(settings()).contains("TAG=" + A);
	}

	@Test
	void onlyTheTagChangesInTheSettings() throws Exception {
		run("use", A);
		assertThat(settings()).isEqualTo("DOMAIN=example.com\nTAG=" + A + "\nDB_PASSWORD=a/b&c\n");

		run("works");
		assertThat(exitCode("use", "latest")).isEqualTo(1);
		assertThat(exitCode("use")).isEqualTo(1);
		assertThat(settings()).contains("TAG=" + A);
	}

	@Test
	void aTagEditedByHandStillCounts() throws Exception {
		Files.writeString(server.resolve(".env"), "TAG='" + A + "'  # the current one\n");
		run("works");
		run("use", B);
		assertThat(wayBack()).isEqualTo(A);
	}

	private void deployed(String tag) throws Exception {
		run("use", tag);
		run("works");
	}

	private String wayBack() throws IOException {
		String line = Files.readAllLines(server.resolve("deploys.log")).getLast();
		return line.substring(line.indexOf("go back to: ") + "go back to: ".length());
	}

	private String settings() throws IOException {
		return Files.readString(server.resolve(".env"));
	}

	private void run(String... arguments) throws Exception {
		assertThat(exitCode(arguments)).isZero();
	}

	private int exitCode(String... arguments) throws Exception {
		List<String> command = new ArrayList<>(List.of("bash", server.resolve("version.sh").toString()));
		command.addAll(List.of(arguments));
		return new ProcessBuilder(command).redirectErrorStream(true)
			.redirectOutput(server.resolve("output.txt").toFile())
			.start()
			.waitFor();
	}

}
