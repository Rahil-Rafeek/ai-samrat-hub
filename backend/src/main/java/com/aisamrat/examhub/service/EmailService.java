package com.aisamrat.examhub.service;

import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String smtpUsername;

    @Value("${examhub.mail.from:}")
    private String mailFrom;

    @Value("${examhub.mail.sender-name:AisamratAssessment}")
    private String mailSenderName;

    public EmailService(@Autowired(required = false) JavaMailSender mailSender) {
        this.mailSender = mailSender;
    }

    public boolean isConfigured() {
        return mailSender != null && smtpUsername != null && !smtpUsername.isBlank();
    }

    public boolean sendActivationEmail(String toEmail, String fullName, String studentCode, String activationLink) {
        if (!isConfigured()) {
            log.warn("SMTP is not configured (SPRING_MAIL_USERNAME is empty). Skipping email to {}. Activation link: {}", toEmail, activationLink);
            return false;
        }

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");

            String fromAddress = (mailFrom != null && !mailFrom.isBlank()) ? mailFrom : smtpUsername;
            String senderName = (mailSenderName != null && !mailSenderName.isBlank()) ? mailSenderName : "AisamratAssessment";
            helper.setFrom(new InternetAddress(fromAddress, senderName, "UTF-8"));
            helper.setTo(toEmail);
            helper.setSubject(senderName + " - Activate Your Account");

            String htmlBody = """
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                      <h2 style="color: #0f172a; margin-bottom: 8px;">Welcome to %s</h2>
                      <p style="color: #475569; font-size: 14px;">Hello <strong>%s</strong>,</p>
                      <p style="color: #475569; font-size: 14px;">
                        Your assessment portal account has been created.
                        Please click the button below to set your password and activate your account:
                      </p>
                      <div style="margin: 16px 0; padding: 12px 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center;">
                        <span style="color: #64748b; font-size: 12px; display: block; margin-bottom: 4px;">Your Student / Employee Code</span>
                        <strong style="color: #0f172a; font-size: 16px; letter-spacing: 0.5px;">%s</strong>
                      </div>
                      <div style="margin: 24px 0; text-align: center;">
                        <a href="%s" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
                          Activate Account &amp; Set Password
                        </a>
                      </div>
                      <p style="color: #94a3b8; font-size: 11px; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 12px;">
                        This activation link expires in 3 hours.
                      </p>
                    </div>
                    """.formatted(senderName, fullName, studentCode, activationLink);

            helper.setText(htmlBody, true);
            mailSender.send(message);
            log.info("Activation email sent successfully via SMTP to {} ({})", toEmail, studentCode);
            return true;
        } catch (Exception e) {
            log.error("Failed to send SMTP activation email to {}: {}", toEmail, e.getMessage());
            return false;
        }
    }
}
