variable "aws_region" {
  type    = string
  default = "eu-north-1"
}

variable "project_name" {
  type    = string
  default = "iot-lab3"
}

variable "api_key" {
  type      = string
  sensitive = true
}

variable "db_username" {
  type    = string
  default = "iotadmin"
}

variable "db_password" {
  type      = string
  sensitive = true
}
