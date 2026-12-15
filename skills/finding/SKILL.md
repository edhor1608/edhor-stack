---
name: finding
description: Look up a recurring failure by its symptom, or record a verified cause and a way to disprove it for a future debugging session.
---

# Start from the symptom

Use the project's existing findings index or a directory supplied by the user. If neither exists, offer a short note in the reply. Keep the search inside the project.

Search for a distinctive error fragment, then the operation that failed. A previous result is a lead. Compare the affected version, environment and input. Run the cheapest check that could disprove the old explanation before changing code.

Record a finding only when the cause took real investigation, could recur and can be verified again. Prefer updating a matching entry. Save only when the task permits writing to that store. Omit customer data, machine identifiers, private paths and raw logs.

Include a recognizable symptom, the relevant scope, the cause, a falsifying check, the remedy and a dated reference to the evidence. Keep decisions and reasons in the project's decision log. A repeated annoyance that can be removed from the workflow belongs in a friction review.

## Example

A saved selection reappears after reload. The renderer defaults to red when the list length is zero. Compare a missing preference with an explicitly saved empty list. If both inputs already render differently, investigate persistence before changing the renderer.
