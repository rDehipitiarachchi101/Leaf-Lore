package com.leaflore.deploy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

/** The expected values are what "docker compose config" gives for the same lines. */
class ComposeFileTests {

	@TempDir
	Path folder;

	@Test
	void fillsInVariablesTheWayComposeDoes() throws IOException {
		assertThat(compose("""
				environment:
				  PLAIN: ${A}/$A
				  DEFAULTS: ${UNSET:-one} ${EMPTY:-two} ${EMPTY-three}.
				  DOLLAR: pa$$word
				  A:
				""").environment("db")).containsExactlyInAnyOrderEntriesOf(
				Map.of("PLAIN", "a/a", "DEFAULTS", "one two .", "DOLLAR", "pa$word", "A", "a"));
	}

	@Test
	void readsBothKindsOfMountAndLeavesOutNamedVolumes() throws IOException {
		assertThat(compose("""
				volumes:
				  - data:/data
				  - ./one.sql:/one.sql:ro
				  - {type: bind, source: "${UNSET:-.}/two.sql", target: /two.sql}
				""").mounts("db")).containsExactlyInAnyOrderEntriesOf(
				Map.of("/one.sql", "./one.sql", "/two.sql", "./two.sql"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "environment: {X: '${UNSET}'}", "environment: {X: '${EMPTY:?needed}'}",
			"environment: {X: '${A:+other}'}", "environment: {X: '${UNSET:-${A}}'}", "env_file: other.txt",
			"extends: {service: base}" })
	void refusesWhatItCannotRead(String settings) throws IOException {
		ComposeFile compose = compose(settings);
		assertThatIllegalStateException().isThrownBy(() -> compose.environment("db"));
	}

	@Test
	void listsPortsAsWritten() throws IOException {
		assertThat(compose("""
				ports:
				  - "127.0.0.1:5433:5432"
				  - "5433:5432"
				  - "5432"
				  - "${UNSET:-127.0.0.1}:80:80"
				""").ports()).containsExactly("127.0.0.1:5433:5432", "5433:5432", "5432", "127.0.0.1:80:80");
	}

	@ParameterizedTest
	@ValueSource(strings = { "ports: [{target: 5432, published: 5433}]", "extends: {service: base}" })
	void refusesPortsItCannotRead(String settings) throws IOException {
		ComposeFile compose = compose(settings);
		assertThatIllegalStateException().isThrownBy(compose::ports);
	}

	private ComposeFile compose(String db) throws IOException {
		Path file = folder.resolve("compose.yml");
		Files.writeString(file, "services:\n  db:\n" + db.indent(4));
		return new ComposeFile(file, Map.of("A", "a", "EMPTY", ""));
	}

}
