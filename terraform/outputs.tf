output "api_url" {
  value = aws_apigatewayv2_api.iot_api.api_endpoint
}

output "sqs_queue_url" {
  value = aws_sqs_queue.iot_ingest.url
}

output "rds_endpoint" {
  value = aws_db_instance.iot_postgres.address
}
