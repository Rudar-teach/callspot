# CallSpot — 100 ideas and implementation status

Status key: **Done** = implemented in this local version; **Partial** = useful part implemented; **Later** = feasible future work; **Native/deployment** = needs a native app, extra permission, account system, or public deployment.

## Core measurement (1–15)

1. Jitter measurement — **Done**
2. Packet-loss simulation mode — **Later**
3. Multiple packet sizes — **Later**
4. Upload vs. download asymmetry — **Later**
5. DNS resolution time — **Later**
6. TCP vs. UDP comparison — **Native/deployment**
7. Wi-Fi RSSI from the phone — **Native/deployment**
8. Channel interference scan — **Native/deployment**
9. Tests at different times of day — **Partial:** history is timestamped; no scheduler yet
10. Continuous background monitoring — **Later**
11. Call-quality prediction — **Done**
12. Bufferbloat under load — **Later**
13. MTU/path discovery — **Native/deployment**
14. TLS handshake timing — **Later**
15. HTTP keep-alive comparison — **Later**

## Dashboard and visualisation (16–30)

16. Live RTT line chart — **Done**
17. Room/time heatmap — **Later**
18. Room comparison chart — **Partial:** live chart and metric cards; no dedicated bar chart
19. Best-room badge and confidence — **Done**
20. CSV export — **Done**
21. PDF report — **Partial:** print/PDF view
22. Saved test history — **Done:** browser local storage
23. Previous-test ghost overlay — **Later**
24. Room photos/custom names — **Later**
25. Dark mode — **Done:** dark default with light toggle
26. Responsive tablet layout — **Done**
27. Keyboard shortcuts — **Done:** `1`, `2`, `3`
28. Print-friendly view — **Done**
29. Sortable results — **Later**
30. Date-range filter — **Later**

## Phone client (31–45)

31. Phone IP and Wi-Fi SSID — **Partial:** browser connection info only; SSID/IP are not exposed reliably to web pages
32. Phone can start a test — **Done**
33. Countdown before test — **Later**
34. Vibrate on completion — **Done** where supported
35. Keep screen awake — **Done** where Wake Lock is supported
36. Landscape support — **Partial:** responsive layout
37. Battery recorded with test — **Partial:** displayed locally, deliberately not sent or stored
38. Airplane/offline warning — **Partial:** online/offline status is shown
39. Multiple phones simultaneously — **Partial:** server supports separate sockets/rooms; UI is one phone per room
40. Phone-to-phone latency — **Later**
41. Abort button — **Done**
42. Background test — **Native/deployment**
43. GPS location tagging — **Not collecting by design**
44. Device model stored — **Not collecting by design**
45. Push notification — **Native/deployment**

## Server and analytics (46–60)

46. REST API for results — **Done:** `/api/results` and `/api/recommendation`
47. User accounts — **Native/deployment**
48. Multi-home labels — **Later**
49. Weekly email report — **Native/deployment**
50. Public shareable result link — **Partial:** copy local phone link only
51. Rate limiting — **Done:** basic HTTP and start-request limits
52. Health endpoint — **Done:** `/health`
53. Dockerfile — **Later**
54. systemd service — **Later**
55. Prometheus metrics — **Later**
56. Log rotation — **Later**
57. HTTPS — **Native/deployment**
58. Reverse-proxy configuration — **Native/deployment**
59. Persistent database — **Later**
60. Retention policy — **Partial:** server history capped at 100; no age-based deletion

## Comparison and benchmarking (61–75)

61. Neighbour Wi-Fi scan — **Native/deployment**
62. Before/after router reboot — **Partial:** compare timestamped history manually
63. 2.4 GHz vs. 5 GHz comparison — **Later:** needs band labels or native data
64. Wi-Fi vs. Ethernet — **Partial:** manual comparison through history
65. Reference-room benchmark — **Partial:** room scores are comparable
66. Router-position A/B test — **Partial:** compare history manually
67. Seasonal comparison — **Partial:** timestamped history
68. Golden-sample baseline — **Later**
69. Regression alert — **Later**
70. Anonymous leaderboard — **Native/deployment**, opt-in only
71. ISP tagging — **Later**
72. Router-model tagging — **Later**
73. Distance-from-router estimate — **Later**
74. Wall/material tagging — **Later**
75. Time-of-day heatmap — **Later**

## Alerts and notifications (76–85)

76. Desktop degradation notification — **Later**
77. SMS alert — **Native/deployment**
78. Slack/Discord webhook — **Later**
79. Email summary — **Native/deployment**
80. Browser-tab completion notification — **Partial:** in-page toast/status
81. Sound alert — **Later**
82. Threshold rule engine — **Later**
83. Quiet hours — **Later**
84. Escalating alerts — **Later**
85. Smart-home integration — **Native/deployment**

## Accessibility and polish (86–92)

86. WCAG AA contrast — **Partial:** designed for contrast; formal audit still needed
87. Screen-reader labels — **Partial:** semantic labels/live regions; formal audit still needed
88. Reduced-motion support — **Done**
89. High-contrast mode — **Later**
90. Font-size scaling — **Partial:** responsive type and browser zoom
91. Localisation — **Later**
92. Touch targets at least 44 px — **Done** for primary controls

## Testing and quality (93–100)

93. Scoring unit tests — **Done**
94. Socket.io integration test — **Done**
95. Playwright end-to-end test — **Later**
96. Concurrent-phone load test — **Later**
97. Chaos/disconnect test — **Partial:** abort/incomplete flow is integration-tested; random kill test is not
98. Coverage threshold — **Later**
99. Linting/formatting — **Later**
100. CI pipeline — **Later**
