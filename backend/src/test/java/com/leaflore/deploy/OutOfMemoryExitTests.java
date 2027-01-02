package com.leaflore.deploy;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Docker restarts only a container that exits, but Java can stay up without answering after it runs out of memory.
 * Exiting is a safety net; it does not stop memory from running out.
 */
class OutOfMemoryExitTests {

	@TempDir
	Path temp;

	@Test
	void javaExitsSoThatDockerCanRestartIt() throws Exception {
		List<String> command = new ArrayList<>();
		command.add(Path.of(System.getProperty("java.home"), "bin", "java").toString());
		command.addAll(javaFlagsInDockerfile());
		// Last, so the heap stays small even if the Dockerfile sets its own -Xmx
		command.add("-Xmx32m");
		command.add("-cp");
		command.add(Path.of(MemoryFiller.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString());
		command.add(MemoryFiller.class.getName());

		File output = temp.resolve("output.txt").toFile();
		ProcessBuilder builder = new ProcessBuilder(command).redirectErrorStream(true).redirectOutput(output);
		// Java also reads flags from environment variables; only the Dockerfile's may count here
		builder.environment().clear();

		Process process = builder.start();
		try {
			boolean exited = process.waitFor(20, TimeUnit.SECONDS);
			assertThat(exited)
				.as("Java kept running after running out of memory, so Docker would not restart it. Output:%n%s",
						Files.readString(output.toPath()))
				.isTrue();
			// Java uses 3 for this exit, and 1 when it can't start or the program crashes
			assertThat(process.exitValue())
				.as("exit code. Output:%n%s", Files.readString(output.toPath()))
				.isEqualTo(3);
		}
		finally {
			process.destroyForcibly().waitFor();
		}
	}

	/** What the ENTRYPOINT passes to Java itself: everything between "java" and "-jar". */
	private static List<String> javaFlagsInDockerfile() throws IOException {
		List<String> entrypoints = Files.readAllLines(Path.of("Dockerfile"))
			.stream()
			.filter(line -> line.startsWith("ENTRYPOINT"))
			.toList();
		assertThat(entrypoints).hasSize(1);
		List<String> words = Pattern.compile("\"([^\"]*)\"")
			.matcher(entrypoints.getFirst())
			.results()
			.map(match -> match.group(1))
			.toList();
		assertThat(words).startsWith("java").contains("-jar");
		return words.subList(1, words.indexOf("-jar"));
	}

	static class MemoryFiller {

		public static void main(String[] args) throws InterruptedException {
			// A second thread, like a request in a server: the main thread outlives it.
			// If main itself died, Java would exit with or without the Dockerfile's flags.
			Thread request = new Thread(() -> {
				List<byte[]> kept = new ArrayList<>();
				while (true) {
					kept.add(new byte[1024 * 1024]);
				}
			});
			request.start();
			request.join();
			System.out.println("still running");
			// Ends by itself, in case the test is killed before it can stop this process
			Thread.sleep(60_000);
		}

	}

}
