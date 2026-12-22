package com.leaflore.auth;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
class DemoReadOnlyConfig implements WebMvcConfigurer {

	private final DemoReadOnlyInterceptor demoReadOnly;

	DemoReadOnlyConfig(DemoReadOnlyInterceptor demoReadOnly) {
		this.demoReadOnly = demoReadOnly;
	}

	/**
	 * Every API write is checked, except the few auth endpoints a demo visitor needs to switch accounts.
	 * This is an allowlist on purpose: a new endpoint (say, change email) is blocked for the demo until someone
	 * decides otherwise. Logout needs no entry here: Spring Security handles it before the request reaches MVC.
	 */
	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(demoReadOnly)
			.addPathPatterns("/api/**")
			.excludePathPatterns("/api/auth/login", "/api/auth/signup", "/api/auth/demo");
	}

}
