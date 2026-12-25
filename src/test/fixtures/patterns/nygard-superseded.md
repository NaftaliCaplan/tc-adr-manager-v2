# 7. Poll the Payment Provider for Status

## Status

Superseded by [9. Use Payment Webhooks](0009-use-payment-webhooks.md)

## Context

The payment provider did not offer webhooks when we integrated it.

## Decision

We poll the provider's status endpoint every 30 seconds for payments that are still pending.

## Consequences

* Payment confirmation can lag by up to 30 seconds.
* Polling adds roughly 2,000 requests an hour at current volume.
