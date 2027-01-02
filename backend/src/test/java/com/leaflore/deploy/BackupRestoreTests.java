package com.leaflore.deploy;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.testcontainers.utility.ResourceReaper;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs a copy of deploy/backup.sh, and the commands under "Restore" in deploy/README.md as they are written there,
 * on a throwaway database started from deploy/compose.prod.yml. Nothing is uploaded, and no port is published.
 */
class BackupRestoreTests {

	private static final Path DEPLOY = Path.of("../deploy");

	private static final Path MIGRATIONS = Path.of("src/main/resources/db/migration");

	/** compose.prod.yml names its project leaflore-prod, so every command here needs this name instead. */
	private static final String PROJECT = "leaflore-test-" + UUID.randomUUID().toString().substring(0, 8);

	private static final String COMPOSE = "docker compose -f compose.prod.yml ";

	private static final String SESSION_ID = "5e551017-0000-4000-8000-000000000001";

	private static final String BEFORE = "written before the backup";

	private static final String AFTER = "written after the backup";

	/** Stands in for ~/leaflore on the server. */
	@TempDir
	static Path server;

	@BeforeAll
	static void startTheDatabase() throws Exception {
		for (String file : List.of("backup.sh", "compose.prod.yml", "init-db.sql")) {
			Files.copy(DEPLOY.resolve(file), server.resolve(file));
		}
		Files.createDirectory(server.resolve("backups"));

		// The script and the README don't say -p, so make sure they can only reach the throwaway project
		String config = succeeds(run(null, "docker", "compose", "-f", "compose.prod.yml", "config"));
		assertThat(config.lines()).contains("name: " + PROJECT);

		// Cleans up even if the JVM is killed before @AfterAll
		ResourceReaper.instance().registerLabelsFilterForCleanup(Map.of("com.docker.compose.project", PROJECT));
		succeeds(compose(null, "up", "-d", "--wait", "--wait-timeout", "90", "db"));

		admin("CREATE DATABASE leaflore_clean OWNER leaflore");
		for (Path migration : migrations()) {
			succeeds(compose(migration, "exec", "-T", "db", "psql", "-U", "leaflore", "-d", "leaflore_clean", "-v",
					"ON_ERROR_STOP=1"));
		}
	}

	@AfterAll
	static void removeTheDatabase() throws Exception {
		succeeds(compose(null, "down", "-v"));
	}

	@BeforeEach
	void aDatabaseWithOneReflectionAndOneLogin() throws Exception {
		for (String database : List.of("leaflore", "leaflore_restore", "leaflore_old", "leaflore_failed")) {
			admin("DROP DATABASE IF EXISTS " + database + " WITH (FORCE)");
		}
		admin("CREATE DATABASE leaflore OWNER leaflore TEMPLATE leaflore_clean");
		Files.deleteIfExists(server.resolve("FILE.dump"));
		for (Path old : backups()) {
			Files.delete(old);
		}

		addSitting(BEFORE);
		sql("leaflore", "INSERT INTO spring_session VALUES ('" + SESSION_ID + "', '" + SESSION_ID
				+ "', 0, 0, 1209600, 0, 'demo@example.com')");
		sql("leaflore", "INSERT INTO spring_session_attributes VALUES ('" + SESSION_ID + "', 'login', 'secret')");
	}

	@Test
	void theBackupHasTheReflectionsButNoLogins() throws Exception {
		Path dump = backUp();

		String contents = succeeds(compose(dump, "exec", "-T", "db", "pg_restore", "-f", "-"));
		assertThat(contents).contains(BEFORE)
			.contains("CREATE TABLE public.spring_session (")
			.contains("CREATE TABLE public.spring_session_attributes (")
			// A table's rows follow this line, so it also covers spring_session_attributes
			.doesNotContain("COPY public.spring_session")
			.doesNotContain(SESSION_ID);
	}

	@Test
	void theReadmeRestoreBringsTheBackupBack() throws Exception {
		Files.copy(backUp(), server.resolve("FILE.dump"));
		addSitting(AFTER);
		String live = snapshot();

		restoreIntoTheNewDatabase();
		assertThat(snapshot()).as("the live database before the swap").isEqualTo(live);

		succeeds(readme(4, 1));
		assertThat(reflections("leaflore")).contains(BEFORE).doesNotContain(AFTER);
		assertThat(reflections("leaflore_old")).contains(BEFORE, AFTER);

		succeeds(readme(6, 1));
		assertThat(databases()).contains("leaflore").doesNotContain("leaflore_old", "leaflore_restore");
	}

	@Test
	void restoringAnOlderDumpLogsEveryoneOut() throws Exception {
		// Backups used to be taken like this, with the logins in them
		Result dump = compose(null, "exec", "-T", "db", "pg_dump", "-U", "leaflore", "-Fc", "leaflore");
		succeeds(dump);
		Path file = Files.write(server.resolve("FILE.dump"), dump.output());
		assertThat(succeeds(compose(file, "exec", "-T", "db", "pg_restore", "-f", "-"))).contains(SESSION_ID);

		restoreIntoTheNewDatabase();
		succeeds(readme(4, 1));

		assertThat(reflections("leaflore")).contains(BEFORE);
		assertThat(sql("leaflore", "SELECT count(*) FROM spring_session")).isEqualTo("0");
		assertThat(sql("leaflore", "SELECT count(*) FROM spring_session_attributes")).isEqualTo("0");
	}

	@Test
	void aBrokenDumpChangesNothing() throws Exception {
		byte[] dump = Files.readAllBytes(backUp());
		Path file = Files.write(server.resolve("FILE.dump"), Arrays.copyOf(dump, dump.length - 100));
		// Its table of contents is still readable, so the restore fails partway and not at the start
		succeeds(compose(file, "exec", "-T", "db", "pg_restore", "--list"));
		String live = snapshot();

		succeeds(readme(2, 1));
		Result restore = readme(3, 1);

		assertThat(restore.exitCode()).as(restore.toString()).isNotZero();
		assertThat(restore.text().lines()).doesNotContain("RESTORED");
		assertThat(sql("leaflore_restore", "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))
			.as("tables left behind")
			.isEmpty();
		assertThat(snapshot()).as("the live database").isEqualTo(live);
	}

	/** Without the database that should take over, the first rename works and the second fails. */
	@ParameterizedTest
	@CsvSource({ "4, 1, leaflore_restore", "6, 2, leaflore_old" })
	void aHalfFailedSwapChangesNothing(int step, int block, String missing) throws Exception {
		String live = snapshot();
		List<String> databases = databases();

		Result swap = readme(step, block);

		assertThat(swap.exitCode()).as(swap.toString()).isNotZero();
		assertThat(swap.errors()).contains("database \"" + missing + "\" does not exist");
		assertThat(databases()).isEqualTo(databases);
		assertThat(snapshot()).as("the live database").isEqualTo(live);
	}

	@Test
	void goingBackReturnsTheOldDatabase() throws Exception {
		Files.copy(backUp(), server.resolve("FILE.dump"));
		addSitting(AFTER);
		String live = snapshot();
		restoreIntoTheNewDatabase();
		succeeds(readme(4, 1));

		succeeds(readme(6, 2));
		assertThat(snapshot()).as("the live database").isEqualTo(live);

		succeeds(readme(6, 3));
		assertThat(databases()).contains("leaflore").doesNotContain("leaflore_failed", "leaflore_old");
	}

	/** Runs the script as cron does, and returns the one dump it made. */
	private static Path backUp() throws Exception {
		assertThat(succeeds(run(null, "bash", "backup.sh"))).contains("OK backed up to");
		List<Path> dumps = backups();
		assertThat(dumps).hasSize(1);
		return dumps.getFirst();
	}

	private static List<Path> backups() throws IOException {
		try (Stream<Path> files = Files.list(server.resolve("backups"))) {
			return files.filter(file -> file.toString().endsWith(".dump")).toList();
		}
	}

	/** Steps 2 and 3 of the README, before the swap. */
	private static void restoreIntoTheNewDatabase() throws Exception {
		succeeds(readme(2, 1));
		assertThat(databases()).contains("leaflore_restore");
		assertThat(succeeds(readme(3, 1)).lines()).contains("RESTORED");
	}

	/** Runs one code block from a numbered step under "Restore", as if it were pasted into a terminal. */
	private static Result readme(int step, int block) throws Exception {
		List<String> blocks = codeBlocks(step);
		assertThat(blocks).as("code blocks in step %d of Restore", step).hasSizeGreaterThanOrEqualTo(block);
		String commands = blocks.get(block - 1);
		if (step == 2) {
			// The commands already start in the folder that stands in for this one
			assertThat(commands).startsWith("cd ~/leaflore\n");
			commands = commands.substring("cd ~/leaflore\n".length());
		}
		if (step == 3) {
			assertThat(commands).contains("< FILE.dump");
		}
		// If the steps are ever renumbered, never run one that reaches a real server or another project
		assertThat(commands).startsWith(COMPOSE)
			.doesNotContain("scp", "ssh", "aws", " -p ", "--project-name", "COMPOSE_PROJECT_NAME");
		return run(null, "bash", "-c", commands);
	}

	/** In a numbered step, code is indented by 8 spaces or more and everything else by less. */
	private static List<String> codeBlocks(int step) throws IOException {
		List<String> lines = Files.readAllLines(DEPLOY.resolve("README.md"));
		assertThat(lines).contains("## Restore");
		List<String> blocks = new ArrayList<>();
		boolean inStep = false;
		boolean inCode = false;
		for (String line : lines.subList(lines.indexOf("## Restore") + 1, lines.size())) {
			if (line.startsWith("## ")) {
				break;
			}
			if (line.matches("\\d+\\. .*")) {
				inStep = line.startsWith(step + ". ");
			}
			boolean code = inStep && line.startsWith(" ".repeat(8));
			if (code && inCode) {
				blocks.add(blocks.removeLast() + line.substring(8) + "\n");
			}
			else if (code) {
				blocks.add(line.substring(8) + "\n");
			}
			inCode = code;
		}
		return blocks;
	}

	/** In the order Flyway runs them: V10 comes after V9. */
	private static List<Path> migrations() throws IOException {
		try (Stream<Path> files = Files.list(MIGRATIONS)) {
			return files.sorted(Comparator.comparingInt(
					file -> Integer.parseInt(file.getFileName().toString().replaceFirst("V(\\d+)__.*", "$1"))))
				.toList();
		}
	}

	private static void addSitting(String reflection) throws Exception {
		sql("leaflore", "INSERT INTO reading_session (my_book_id, local_date, pages_read, goal_pages, pulled_forward,"
				+ " dragged) VALUES (1, '2026-12-20', 5, 20, '" + reflection + "', 'nothing')");
	}

	private static List<String> reflections(String database) throws Exception {
		return sql(database, "SELECT pulled_forward FROM reading_session").lines().toList();
	}

	/** Everything in the live database, schema and rows, as text. */
	private static String snapshot() throws Exception {
		return succeeds(compose(null, "exec", "-T", "db", "pg_dump", "-U", "leaflore", "leaflore")).lines()
			// Newer versions of pg_dump put a random token on these two lines
			.filter(line -> !line.startsWith("\\restrict") && !line.startsWith("\\unrestrict"))
			.collect(Collectors.joining("\n"));
	}

	private static List<String> databases() throws Exception {
		return admin("SELECT datname FROM pg_database ORDER BY datname").lines().toList();
	}

	private static String sql(String database, String statement) throws Exception {
		return psql("leaflore", database, statement);
	}

	private static String admin(String statement) throws Exception {
		return psql("postgres", "postgres", statement);
	}

	private static String psql(String user, String database, String statement) throws Exception {
		return succeeds(compose(null, "exec", "-T", "db", "psql", "-U", user, "-d", database, "-qtA", "-v",
				"ON_ERROR_STOP=1", "-c", statement))
			.strip();
	}

	/** The test's own commands name the project themselves, so "down -v" can't reach any other one. */
	private static Result compose(Path input, String... arguments) throws Exception {
		List<String> command = new ArrayList<>(
				List.of("docker", "compose", "-p", PROJECT, "-f", "compose.prod.yml"));
		command.addAll(List.of(arguments));
		return run(input, command.toArray(String[]::new));
	}

	private static Result run(Path input, String... command) throws Exception {
		Path output = server.resolve("output.txt");
		Path errors = server.resolve("errors.txt");
		ProcessBuilder builder = new ProcessBuilder(command).directory(server.toFile())
			.redirectInput(input == null ? new File("/dev/null") : input.toFile())
			.redirectOutput(output.toFile())
			.redirectError(errors.toFile());
		Map<String, String> environment = builder.environment();
		environment.keySet().removeIf(name -> name.startsWith("COMPOSE_"));
		environment.putAll(Map.of("COMPOSE_PROJECT_NAME", PROJECT, "TAG", "unused", "DOMAIN", "localhost",
				"DB_PASSWORD", "app-password", "DB_ADMIN_PASSWORD", "admin-password", "BACKUP_LOCAL_DIR",
				server.resolve("backups").toString()));

		Process process = builder.start();
		// "up" may have to download Postgres first
		boolean finished = process.waitFor(List.of(command).contains("up") ? 5 : 2, TimeUnit.MINUTES);
		if (!finished) {
			process.descendants().forEach(ProcessHandle::destroyForcibly);
			process.destroyForcibly().waitFor();
		}
		Result result = new Result(process.exitValue(), Files.readAllBytes(output), Files.readString(errors));
		assertThat(finished).as("%s finished in time: %s", String.join(" ", command), result).isTrue();
		return result;
	}

	/** Checks that a command worked, and returns what it printed. */
	private static String succeeds(Result result) {
		assertThat(result.exitCode()).as(result.toString()).isZero();
		return result.text();
	}

	/** The output stays as bytes because a dump isn't text. */
	private record Result(int exitCode, byte[] output, String errors) {

		String text() {
			return new String(output, StandardCharsets.UTF_8);
		}

		@Override
		public String toString() {
			return "exit " + exitCode + "\n" + text() + errors;
		}

	}

}
