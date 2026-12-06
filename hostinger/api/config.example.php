<?php
/**
 * Hostinger configuration file.
 * Copy this file to `api/config.php` inside your subdomain's folder on Hostinger
 * and fill in your email settings (never commit real secrets to Git).
 */
return [
    // Public base URL of your study portal (e.g. 'https://study.almeharconstruction.com')
    'APP_URL' => '',

    // Option 1 (Recommended): Resend REST API (https://resend.com)
    'RESEND_API_KEY' => '',

    // Option 2: Hostinger Email or custom SMTP (e.g. 'smtp.hostinger.com', port 465)
    'SMTP_HOST' => '',
    'SMTP_PORT' => 465,
    'SMTP_USER' => '',
    'SMTP_PASS' => '',

    // Must be a real mailbox on your verified domain (e.g. 'A-Level Study Hub <study@almeharconstruction.com>')
    'EMAIL_FROM' => '',

    // Option 3: Built-in PHP mail() (only attempted when EMAIL_FROM is set to a real domain mailbox)
    'ENABLE_PHP_MAIL' => false,
];
