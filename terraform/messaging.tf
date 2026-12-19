resource "aws_sqs_queue" "iot_dlq" {
  name                      = "${var.project_name}-dlq"
  message_retention_seconds = 1209600 # 14 днів
}

resource "aws_sqs_queue" "iot_ingest" {
  name                       = "${var.project_name}-ingest"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 86400

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.iot_dlq.arn
    maxReceiveCount     = 3
  })
}
