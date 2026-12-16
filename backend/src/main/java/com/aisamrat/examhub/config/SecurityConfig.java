package com.aisamrat.examhub.config;

import com.aisamrat.examhub.security.JwtAuthenticationFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(csrf -> csrf.disable())
            .headers(headers -> headers.frameOptions(frame -> frame.disable())) // For H2 console
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(
                    "/",
                    "/index.html",
                    "/assets/**",
                    "/*.ico",
                    "/*.png",
                    "/*.svg",
                    "/api/auth/**",
                    "/api/certificates/verify/**",
                    "/api/certificates/download/**",
                    "/api/public/**",
                    "/ws/**",
                    "/h2-console/**",
                    "/error"
                ).permitAll()
                .requestMatchers("/api/admin/users", "/api/admin/users/**").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/admin/backups", "/api/admin/backups/**", "/api/admin/intelligence/**", "/api/admin/system-health").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/admin/dashboard/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_DASHBOARD_VIEW")
                .requestMatchers("/api/admin/reports/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_REPORTS_EXPORT")
                .requestMatchers("/api/admin/employees", "/api/admin/employees/**", "/api/admin/roster/**", "/api/admin/intake/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_CANDIDATES_MANAGE")
                .requestMatchers("/api/admin/examinations", "/api/admin/examinations/**", "/api/admin/coding-exam/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_EXAMS_MANAGE")
                .requestMatchers("/api/admin/proctoring/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_PROCTORING_VIEW")
                .requestMatchers("/api/admin/questions", "/api/admin/questions/**", "/api/admin/subjects").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_QUESTION_BANK_MANAGE")
                .requestMatchers("/api/admin/coding-problems", "/api/admin/coding-problems/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_CODING_ASSESSMENT")
                .requestMatchers("/api/admin/audit-logs").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_AUDIT_LOGS_VIEW")
                .requestMatchers("/api/admin/certificates/**", "/api/certificates/all", "/api/certificates/*/revoke").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_CERTIFICATES_MANAGE")
                .requestMatchers("/api/evaluator/submissions/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_SUBMISSIONS_REVIEW")
                .requestMatchers("/api/coding/**").hasAnyAuthority("ROLE_SUPER_ADMIN", "PERM_CODING_ASSESSMENT", "PERM_CANDIDATE_PORTAL")
                .requestMatchers("/api/admin/**").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/evaluator/**").hasAnyRole("EVALUATOR", "SUPER_ADMIN")
                .requestMatchers("/api/employee/**").hasRole("EMPLOYEE")
                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOriginPatterns(List.of("*"));
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        config.setExposedHeaders(List.of("Authorization", "Content-Disposition"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}

