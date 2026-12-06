<?php
/**
 * Hostinger configuration file.
 * Copy this file to `api/config.php` inside your study subdomain's folder on Hostinger
 * and enter your Hostinger Email password (never commit real passwords to Git).
 */
return [
    // Public base URL of your study portal
    'APP_URL' => 'https://study.almeharconstruction.com',

    // Option 1 (Recommended for Hostinger Email): SMTP settings
    'SMTP_HOST' => 'smtp.hostinger.com',
    'SMTP_PORT' => 465,
    'SMTP_USER' => 'study@almeharconstruction.com',
    'SMTP_PASS' => '', // <-- Paste your study@almeharconstruction.com mailbox password here

    // Sender header shown to students in their inbox
    'EMAIL_FROM' => 'A-Level Study Hub <study@almeharconstruction.com>',

    // Option 2 (Optional): Resend REST API (leave blank if using Hostinger SMTP above)
    'RESEND_API_KEY' => '',

    // Option 3: Built-in PHP mail() (leave false when using SMTP above)
    'ENABLE_PHP_MAIL' => false,

    // Optional: Google OAuth Web Client ID for one-click "Sign in with Google"
    'GOOGLE_CLIENT_ID' => '',

    // Optional: Custom path to your resources/ folder if stored outside standard Hostinger paths
    'RESOURCES_DIR' => '',
];
