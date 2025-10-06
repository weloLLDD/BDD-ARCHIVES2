import mongoose from "mongoose"; 

const connectDatabase = async() =>{
    try {
        const connect = await mongoose.connect(process.env.MONGO_URLS);
        console.log("Mongo Connected  benzizwe");
    } catch (error) {
    console.log("Erreur connexion MongoDB :", error.message);
    process.exit(1);
}
       
};
 

export default connectDatabase;

