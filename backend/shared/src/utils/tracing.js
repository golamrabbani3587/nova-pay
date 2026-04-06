'use strict';

/**
 * OpenTelemetry Tracing Setup
 * Must be required BEFORE any other modules to ensure auto-instrumentation works.
 *
 * Usage: require('../../../shared/src/utils/tracing')('service-name');
 */

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { Resource } = require('@opentelemetry/resources');
const { SemanticResourceAttributes } = require('@opentelemetry/semantic-conventions');

function initTracing(serviceName) {
  const name = serviceName || process.env.SERVICE_NAME || 'novapay-service';
  const jaegerEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://jaeger:4318/v1/traces';

  const sdk = new NodeSDK({
    resource: new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: name,
    }),
    traceExporter: new OTLPTraceExporter({
      url: jaegerEndpoint,
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': { enabled: true },
        '@opentelemetry/instrumentation-express': { enabled: true },
        '@opentelemetry/instrumentation-mongoose': { enabled: true },
      }),
    ],
  });

  sdk.start();

  process.on('SIGTERM', () => {
    sdk.shutdown().finally(() => process.exit(0));
  });

  console.log(`[Tracing] OpenTelemetry initialized for service: ${name}`);
}

module.exports = initTracing;
