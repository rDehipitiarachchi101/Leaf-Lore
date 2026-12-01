package com.leaflore.auth;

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
		DefaultCookieSerializer serializer = new DefaultCookieSerializer();
		serializer.setCookieName("SESSION");
		serializer.setCookiePath("/");
		serializer.setUseHttpOnlyCookie(true); // JavaScript can't read it, so an injected script can't steal it
		serializer.setSameSite("Lax"); // not sent on cross-site POSTs
		serializer.setUseSecureCookie(secure); // HTTPS-only outside local dev
		return serializer;
	}

}
