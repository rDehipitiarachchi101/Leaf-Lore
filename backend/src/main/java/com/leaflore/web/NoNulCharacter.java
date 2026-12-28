package com.leaflore.web;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import jakarta.validation.ReportAsSingleViolation;
import jakarta.validation.constraints.Pattern;

/**
 * For any text from a request that reaches the database. Postgres text can't hold a NUL character and fails the
 * query, so without this the caller gets a 500. Everything else is allowed, including tabs, line breaks and emoji.
 */
@Pattern(regexp = "[^\\x00]*")
@ReportAsSingleViolation
@Constraint(validatedBy = {})
@Documented
@Target({ ElementType.FIELD, ElementType.PARAMETER })
@Retention(RetentionPolicy.RUNTIME)
public @interface NoNulCharacter {

	String message() default "must not contain a NUL character";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

}
