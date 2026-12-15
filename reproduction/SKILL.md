---
name: reproduction
description: Reproduce and fix a user-visible bug end to end when the user has asked for a fix. For diagnosis alone, stop at a reproducible case.
---

# Reproduce the symptom

Start with what the user did, what they expected and what they observed. Identify the checkout and its current revision. Record any existing edits so another person's work stays intact.

1. Find the smallest interaction that shows the problem on the original code. Use the actual interface if layout, device behavior or a user gesture matters. If the symptom needs access you lack, say which part remains unobserved.
2. Keep the failing input and the actual output. Automate the reproduction when the test can observe the failure. A test that checks only the file dimensions cannot tell whether the photo was cropped correctly.
3. For an authorized fix, change the cause and rerun the same interaction with the same input. Exercise one nearby case that already worked.
4. Give a fresh verifier the expected behavior, reproduction steps and candidate revision when delegation is available and permitted. Let them report their own observations. Otherwise identify the verification as a self-check.

Return the original observation, the cause, the change and the result on the candidate. Name the exact revision or label the result as an uncommitted working tree. If a browser or device check was unavailable, say what the automated check actually covered.
