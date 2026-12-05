<?php
/**
 * Optional Hostinger configuration file.
 * Copy this file to `api/config.php` inside `public_html/api/` and fill in
 * your email delivery settings (never commit real secrets to Git).
 */
return [
    // Public base URL of your site (e.g. 'https://almeharconstruction.com')
    'APP_URL' => '',

    // Recommended for reliable inbox delivery (https://resend.com)
    'RESEND_API_KEY' => '',
    'EMAIL_FROM' => '',

    // Fallback: use Hostinger's built-in PHP mail() when RESEND_API_KEY is empty
    'ENABLE_PHP_MAIL' => true,
];
