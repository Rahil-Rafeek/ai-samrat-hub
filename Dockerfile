# ===================================================
# AI SAMRAT ASSESSMENT HUB - PRODUCTION DOCKERFILE
# Multi-stage Frontend (Node 20) + Backend (Java 21) build
# ===================================================

# Stage 1: Build Frontend SPA
FROM node:20-alpine AS frontend-builder
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build executable JAR with latest frontend bundled
FROM amazoncorretto:21-alpine AS builder
WORKDIR /workspace
RUN apk add --no-cache maven

COPY backend/pom.xml .
RUN mvn dependency:go-offline -B || true

COPY backend/src ./src
COPY --from=frontend-builder /frontend/dist ./src/main/resources/static

RUN mvn clean package -DskipTests -B

# Stage 3: Minimal Production Runtime
FROM amazoncorretto:21-alpine
WORKDIR /app

RUN addgroup -S aisamrat && adduser -S aisamrat -G aisamrat
RUN mkdir -p /app/data /app/certificates && chown -R aisamrat:aisamrat /app

COPY --from=builder /workspace/target/examhub-backend-1.0.0.jar app.jar
RUN chown aisamrat:aisamrat app.jar

USER aisamrat

ENV PORT=8080
EXPOSE 8080

ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:+UseG1GC -Djava.security.egd=file:/dev/./urandom"

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -Dserver.port=${PORT:-8080} -jar app.jar"]
