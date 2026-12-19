package com.leaflore.web;

import java.nio.charset.StandardCharsets;

import jakarta.servlet.ServletRequest;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.util.unit.DataSize;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The chunked-body path, which MockMvc can't reach because it always sets a Content-Length.
 * A chunked request has no Content-Length, so the filter has to read the body to measure it.
 */
class RequestBodyLimitFilterTests {

	private static final int LIMIT = 1024;

	private final RequestBodyLimitFilter filter = new RequestBodyLimitFilter(DataSize.ofBytes(LIMIT),
			JsonMapper.builder().build());

	/** A POST like a chunked upload: a body, a Transfer-Encoding header and no declared length. */
	private static MockHttpServletRequest chunkedPost(byte[] body) {
		MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/sessions") {

			@Override
			public long getContentLengthLong() {
				return -1;
			}

		};
		request.setContent(body);
		request.addHeader("Transfer-Encoding", "chunked");
		return request;
	}

	@Test
	void aChunkedBodyOverTheLimitIsRefusedAndNeverReachesTheApp() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();
		MockFilterChain chain = new MockFilterChain();

		filter.doFilter(chunkedPost(new byte[LIMIT + 1]), response, chain);

		assertThat(response.getStatus()).isEqualTo(413);
		assertThat(response.getContentAsString()).contains("\"status\":413");
		assertThat(chain.getRequest()).as("request passed on").isNull();
	}

	@Test
	void aChunkedBodyAtTheLimitIsPassedOnUnchanged() throws Exception {
		byte[] body = "x".repeat(LIMIT).getBytes(StandardCharsets.UTF_8);
		MockHttpServletResponse response = new MockHttpServletResponse();
		MockFilterChain chain = new MockFilterChain();

		filter.doFilter(chunkedPost(body), response, chain);

		assertThat(response.getStatus()).isEqualTo(200);
		ServletRequest passedOn = chain.getRequest();
		assertThat(passedOn.getInputStream().readAllBytes()).isEqualTo(body);
	}

	@Test
	void aRequestWithoutABodyIsPassedOnAsItIs() throws Exception {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/auth/me");
		MockFilterChain chain = new MockFilterChain();

		filter.doFilter(request, new MockHttpServletResponse(), chain);

		assertThat(chain.getRequest()).isSameAs(request);
	}

}
