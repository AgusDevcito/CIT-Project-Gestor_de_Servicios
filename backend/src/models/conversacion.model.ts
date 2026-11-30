import {
    CreationOptional,
    DataTypes,
    InferAttributes,
    InferCreationAttributes,
    Model,
    NonAttribute,
} from "sequelize";
import { sequelize } from "../config/db.js";
import type { Mensaje } from "./mensaje.model.js";
import type { User } from "./user.model.js";

export const TIPOS_CONVERSACION = ["SERVICIO", "CAPACITACION", "GENERAL"] as const;
export type TipoConversacion = (typeof TIPOS_CONVERSACION)[number];

export const ESTADOS_CONVERSACION = ["ABIERTA", "CERRADA"] as const;
export type EstadoConversacion = (typeof ESTADOS_CONVERSACION)[number];

export class Conversacion extends Model<
    InferAttributes<Conversacion>,
    InferCreationAttributes<Conversacion>
> {
    declare id: CreationOptional<number>;
    declare usuario_id: number;
    declare tipo: CreationOptional<TipoConversacion>;
    declare referencia_id: CreationOptional<number | null>;
    declare asunto: string;
    declare estado: CreationOptional<EstadoConversacion>;
    declare ultimo_mensaje_at: CreationOptional<Date>;
    declare createdAt: CreationOptional<Date>;
    declare updatedAt: CreationOptional<Date>;

    declare Usuario?: NonAttribute<User>;
    declare Mensajes?: NonAttribute<Mensaje[]>;
}

Conversacion.init(
    {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        usuario_id: { type: DataTypes.INTEGER, allowNull: false },
        tipo: {
            type: DataTypes.STRING(30),
            allowNull: false,
            defaultValue: "GENERAL",
        },
        referencia_id: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
        asunto: { type: DataTypes.STRING(200), allowNull: false },
        estado: {
            type: DataTypes.STRING(20),
            allowNull: false,
            defaultValue: "ABIERTA",
        },
        ultimo_mensaje_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
        createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    {
        sequelize,
        modelName: "Conversacion",
        tableName: "Conversaciones",
        timestamps: true,
    },
);
