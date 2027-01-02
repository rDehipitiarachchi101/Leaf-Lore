# Build the jar. Tests run in CI, not here: they need Docker themselves.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /build
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Download dependencies first, so editing code doesn't download them again
RUN ./mvnw -B -q dependency:go-offline
COPY src src
RUN ./mvnw -B -q package -DskipTests && cp target/*.jar app.jar
# Split the jar so rarely-changing libraries and our own code land in separate image layers
RUN java -Djarmode=tools -jar app.jar extract --layers --destination extracted

# Run it: no compiler or source code, and not as root
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --no-create-home leaflore
COPY --from=build /build/extracted/dependencies/ ./
COPY --from=build /build/extracted/spring-boot-loader/ ./
COPY --from=build /build/extracted/snapshot-dependencies/ ./
COPY --from=build /build/extracted/application/ ./
USER leaflore
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8080
# After running out of memory Java can stay up without answering, and Docker restarts only a container that exits.
# A safety net: this does not prevent running out of memory.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-XX:+ExitOnOutOfMemoryError", "-jar", "app.jar"]
