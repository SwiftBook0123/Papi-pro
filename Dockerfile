FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY src ./src
COPY build.sh ./build.sh
RUN sh build.sh
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/build/ToursIca-Web.jar ./app.jar
EXPOSE 10000
CMD ["java", "-jar", "app.jar"]
