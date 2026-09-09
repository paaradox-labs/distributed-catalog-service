import { Kafka, KafkaConfig, Producer } from "kafkajs";
import { MessageProducerBroker } from "../common/types/broker";
import config from "config";
import fs from "fs";

function buildSsl(): KafkaConfig["ssl"] {
    if (config.has("kafka.ssl.caPath")) {
        try {
            const caPath = config.get<string>("kafka.ssl.caPath");
            if (caPath) return { ca: [fs.readFileSync(caPath, "utf-8")] };
        } catch {
            // fall through to default ssl:true (public CA, e.g. Confluent)
        }
    }
    return true;
}

function buildSasl(): KafkaConfig["sasl"] {
    const mechanism = config.has("kafka.sasl.mechanism")
        ? config.get<string>("kafka.sasl.mechanism")
        : "plain";
    const username = config.get<string>("kafka.sasl.username");
    const password = config.get<string>("kafka.sasl.password");
    if (mechanism === "scram-sha-256")
        return { mechanism: "scram-sha-256", username, password };
    if (mechanism === "scram-sha-512")
        return { mechanism: "scram-sha-512", username, password };
    return { mechanism: "plain", username, password };
}

export class KafkaProducerBroker implements MessageProducerBroker {
    private producer: Producer;

    constructor(clientId: string, brokers: string[]) {
        let kafkaConfig: KafkaConfig = {
            clientId,
            brokers,
        };

        if (process.env.NODE_ENV === "production") {
            kafkaConfig = {
                ...kafkaConfig,
                ssl: buildSsl(),
                connectionTimeout: 450000,
                sasl: buildSasl(),
            };
        }

        const kafka = new Kafka(kafkaConfig);
        this.producer = kafka.producer();
    }

    /**
     * Connect the producer
     */
    async connect() {
        await this.producer.connect();
    }

    /**
     * Disconnect the producer
     */
    async disconnect() {
        if (this.producer) {
            await this.producer.disconnect();
        }
    }

    /**
     *
     * @param topic - topic to send the message to
     * @param message  - the message which we are sending
     * @throws {Error} - When the producer is not connected
     */
    async sendMessage(topic: string, message: string) {
        await this.producer.send({
            topic,
            messages: [{ value: message }],
        });
    }
}
