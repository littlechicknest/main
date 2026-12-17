-- web_log_ip (from 20261217080816, made in another session the same day) already saves log-in IPs into private.web_ips:
-- drop the second copy added by web_affiliates_simple, so a log in counts once.
drop trigger if exists web_ip_login on auth.sessions;
drop trigger if exists web_ip_changed on auth.sessions;
drop function if exists private.web_ip_seen();
