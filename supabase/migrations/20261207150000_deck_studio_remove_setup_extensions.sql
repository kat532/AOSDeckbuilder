-- AOS Deck Studio: the one-time login setup and the live checks are done (7 Dec 2026). Remove the outbound-request
-- extensions they used. tests/live/live-check.sql re-creates `http` when it is run again.
drop extension if exists pg_net;
drop extension if exists http;
