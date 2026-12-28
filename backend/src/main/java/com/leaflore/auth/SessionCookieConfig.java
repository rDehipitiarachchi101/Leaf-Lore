package com.leaflore.auth;

import java.util.List;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * The login cookie's flags, set explicitly. Spring Session otherwise copies them from the
 * servlet container, so they could silently differ between environments.
 */
@Configuration
class SessionCookieConfig {

	@Bean
	CookieSerializer cookieSerializer(@Value("${server.servlet.session.cookie.secure}") boolean secure) {
		DefaultCookieSerializer serializer = new NulIgnoringCookieSerializer();
		serializer.setCookieName("SESSION");
		serializer.setCookiePath("/");
		serializer.setUseHttpOnlyCookie(true); // JavaScript can't read it, so an injected script can't steal it
		serializer.setSameSite("Lax"); // not sent on cross-site POSTs
		serializer.setUseSecureCookie(secure); // HTTPS-only outside local dev
		return serializer;
	}

	/**
	 * Anyone can send a made-up cookie. Postgres can't look up an id with a NUL character in it, and no real id
	 * has one, so such a cookie is ignored and the visitor is simply logged out.
	 */
	private static class NulIgnoringCookieSerializer extends DefaultCookieSerializer {

		@Override
		public List<String> readCookieValues(HttpServletRequest request) {
			return super.readCookieValues(request).stream().filter(id -> id.indexOf('\0') < 0).toList();
		}

	}

}
