package com.leaflore.deploy;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Reads what a test needs from a Docker Compose file, with ${VARIABLES} filled in the way Compose does. Kinds of
 * settings it doesn't know are errors, not guesses. Unquoted values such as yes or 12:30 can read differently.
 */
public class ComposeFile {

	/** $$ (a plain $), ${NAME}, ${NAME:-default}, ${NAME:?message} or $NAME. The last part catches every other form. */
	private static final Pattern VARIABLE = Pattern
		.compile("\\$\\$|\\$\\{(\\w+)(?:(:?[-?])([^}$]*))?}|\\$(\\w+)|\\$\\{");

	private final Map<String, Map<String, Object>> services;

	private final Map<String, String> settings;

	@SuppressWarnings("unchecked")
	public ComposeFile(Path file, Map<String, String> settings) throws IOException {
		this.settings = settings;
		try (Reader reader = Files.newBufferedReader(file)) {
			Map<String, Object> root = new Yaml(new SafeConstructor(new LoaderOptions())).load(reader);
			this.services = (Map<String, Map<String, Object>>) root.get("services");
		}
	}

	public String image(String service) {
		return fill(service(service).get("image").toString());
	}

	/** Compose allows "NAME: value" and "- NAME=value". */
	public Map<String, String> environment(String service) {
		for (String unsupported : List.of("env_file", "extends")) {
			if (service(service).containsKey(unsupported)) {
				throw new IllegalStateException(service + " uses " + unsupported + ", which this test can't read");
			}
		}
		Map<String, String> result = new LinkedHashMap<>();
		Object environment = service(service).get("environment");
		if (environment instanceof Map<?, ?> map) {
			map.forEach((name, value) -> result.put(name.toString(),
					value == null ? value(name.toString(), null, null) : fill(value.toString())));
		}
		else if (environment instanceof List<?> list) {
			for (Object entry : list) {
				String[] parts = entry.toString().split("=", 2);
				result.put(parts[0], parts.length == 2 ? fill(parts[1]) : value(parts[0], null, null));
			}
		}
		return result;
	}

	/** Files and folders shared with the container, as container path to host path. Named volumes are left out. */
	public Map<String, String> mounts(String service) {
		Map<String, String> result = new LinkedHashMap<>();
		if (service(service).get("volumes") instanceof List<?> volumes) {
			for (Object volume : volumes) {
				String source;
				String target;
				if (volume instanceof Map<?, ?> map) {
					source = fill(String.valueOf(map.get("source")));
					target = fill(String.valueOf(map.get("target")));
				}
				else {
					String[] parts = fill(volume.toString()).split(":");
					source = parts[0];
					target = parts.length > 1 ? parts[1] : "";
				}
				if (source.startsWith(".") || source.startsWith("/")) {
					result.put(target, source);
				}
			}
		}
		return result;
	}

	/** The ports of every service that are opened on the host, as written, such as "127.0.0.1:5433:5432". */
	public List<String> ports() {
		List<String> result = new ArrayList<>();
		services.forEach((name, service) -> {
			if (service.containsKey("extends")) {
				throw new IllegalStateException(name + " uses extends, which this test can't read");
			}
			if (service.get("ports") instanceof List<?> ports) {
				for (Object port : ports) {
					if (port instanceof Map) {
						throw new IllegalStateException(name + " has a port in the long form, which this test can't read");
					}
					result.add(fill(port.toString()));
				}
			}
		});
		return result;
	}

	private Map<String, Object> service(String name) {
		Map<String, Object> service = services.get(name);
		if (service == null) {
			throw new IllegalStateException("the compose file has no service called " + name);
		}
		return service;
	}

	private String fill(String text) {
		return VARIABLE.matcher(text).replaceAll(match -> Matcher.quoteReplacement(value(match)));
	}

	private String value(MatchResult match) {
		if (match.group().equals("$$")) {
			return "$";
		}
		if (match.group().equals("${")) {
			throw new IllegalStateException("this test can't read this kind of ${...}");
		}
		return match.group(4) != null ? value(match.group(4), null, null)
				: value(match.group(1), match.group(2), match.group(3));
	}

	/** With a colon, an empty value counts as missing. */
	private String value(String name, String rule, String fallback) {
		String value = settings.get(name);
		if (value != null && !(value.isEmpty() && rule != null && rule.startsWith(":"))) {
			return value;
		}
		if (rule != null && rule.endsWith("-")) {
			return fallback;
		}
		throw new IllegalStateException("the test gives no value for " + name);
	}

}
