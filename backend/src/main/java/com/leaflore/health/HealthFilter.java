package com.leaflore.health;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Answers GET and HEAD /api/health for the outside uptime monitor. Public, so it says only up or down, never why.
 * <p>
 * A filter ahead of the session filter, not a controller: Spring looks up the session cookie of every request that
 * reaches a controller, so made-up cookies sent to a public controller would each cost a database query.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
class HealthFilter extends OncePerRequestFilter {

	private final DatabaseCheck database;

	HealthFilter(DatabaseCheck database) {
		this.database = database;
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		boolean read = request.getMethod().equals("GET") || request.getMethod().equals("HEAD");
		return !(read && request.getRequestURI().equals("/api/health"));
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		boolean up = database.isUp();
		response.setStatus(up ? HttpStatus.OK.value() : HttpStatus.SERVICE_UNAVAILABLE.value());
		response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		response.getWriter().write(up ? "{\"status\":\"up\"}" : "{\"status\":\"down\"}");
	}

}
