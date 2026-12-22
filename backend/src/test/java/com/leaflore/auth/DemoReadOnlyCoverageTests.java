package com.leaflore.auth;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import static com.leaflore.TestAuth.demoReader;
import static com.leaflore.TestAuth.signUpNewReader;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Proves the read-only rule is central: an endpoint that exists only in this test, and that nobody wrote a demo
 * check for, is still closed to the demo. Kept in its own class because the extra controller needs its own
 * Spring context, and the other test classes can keep sharing theirs.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, DemoReadOnlyCoverageTests.WriteController.class })
@Transactional
class DemoReadOnlyCoverageTests {

	@Autowired
	MockMvc mvc;

	@RestController
	static class WriteController {

		@PostMapping("/api/test-only/write")
		String create() {
			return "written";
		}

		@DeleteMapping("/api/test-only/write")
		String remove() {
			return "deleted";
		}

	}

	@Test
	void aNewWriteEndpointIsClosedToTheDemo() throws Exception {
		mvc.perform(post("/api/test-only/write").with(demoReader()).with(csrf())).andExpect(status().isForbidden());
		mvc.perform(delete("/api/test-only/write").with(demoReader()).with(csrf())).andExpect(status().isForbidden());
	}

	@Test
	void aNewWriteEndpointStillWorksForARealReader() throws Exception {
		var reader = signUpNewReader(mvc, "reader@example.com");
		mvc.perform(post("/api/test-only/write").with(reader).with(csrf())).andExpect(status().isOk());
		mvc.perform(delete("/api/test-only/write").with(reader).with(csrf())).andExpect(status().isOk());
	}

}
